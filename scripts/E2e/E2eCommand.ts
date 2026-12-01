import path from 'node:path';
import { Checkout } from '../Checkout.ts';
import { AgentDevice, type AgentDeviceVerb } from './AgentDevice.ts';
import { BuildStampFile } from './BuildStampFile.ts';
import { CheckBundleStamp } from './CheckBundleStamp.ts';
import { DatabaseLogGuard } from './DatabaseLogGuard.ts';
import { E2eTarget } from './E2eTarget.ts';
import { PushGolden } from './PushGolden.ts';
import { StampBuild } from './StampBuild.ts';
import { UnlockSecret } from './UnlockSecret.ts';

export type E2eMode = 'suite' | 'flow' | 'replay';

/**
 * E2eCommand - one agent-device run against a target, guarded end to end when it
 * is a scenario run: stamp the bundle, push the golden, arm the device log guard,
 * run, check the log, check the verdict stamps. The first failing step stops the
 * chain and its status is the answer; the stamp is reset in every case. A bare
 * `replay` skips the guards: for throwaway flows that write no verdict.
 *
 * CLI: node scripts/E2e/E2eCommand.ts <android|ios> suite|flow|replay [flow.ad] [options]
 */
export class E2eCommand {
    public static readonly FLOW_VARIABLE = 'E2E_FLOW';
    public static readonly MODES: readonly E2eMode[] = ['suite', 'flow', 'replay'];
    public static readonly USAGE = [
        'Usage: node scripts/E2e/E2eCommand.ts <android|ios> suite|flow|replay [flow.ad] [--session <name>] [--timeout <ms>] [--dry-run]',
        '',
        '  suite            the whole suite of the target: agent-device test, fail fast, guarded',
        '  flow [flow.ad]   one scenario flow: agent-device replay, guarded',
        `                   default flow: the one given, else $E2E_FLOW, else the flow of the target`,
        '  replay <flow.ad> one bare flow: no stamp, no golden, no guard',
        '',
        '  --session <name>  agent-device session (default: the session of the target)',
        `  --timeout <ms>    agent-device budget (default: ${AgentDevice.TIMEOUT_MS})`,
        '  --save-script <path>',
        '                    re-record: agent-device commits the healed script at session teardown',
        '                    (ADR 0012, flow and replay only)',
        '  --dry-run          print the plan, touch nothing',
        '  --help             print this usage',
    ].join('\n');

    public readonly flowPattern: string;
    public readonly isDryRun: boolean;
    public readonly mode: E2eMode;
    public readonly saveScriptPath?: string;
    public readonly sessionName: string;
    public readonly target: E2eTarget;
    public readonly timeoutMs: number;

    private constructor(
        mode: E2eMode,
        target: E2eTarget,
        flowPattern: string,
        sessionName: string,
        timeoutMs: number,
        isDryRun: boolean,
        saveScriptPath?: string,
    ) {
        this.mode = mode;
        this.target = target;
        this.flowPattern = flowPattern;
        this.sessionName = sessionName;
        this.timeoutMs = timeoutMs;
        this.isDryRun = isDryRun;
        this.saveScriptPath = saveScriptPath;
    }

    public static fromArguments(commandLine: readonly string[], environment: Readonly<Record<string, string | undefined>>): E2eCommand {
        const [targetName = '', modeName = '', ...rest] = commandLine;
        const target = E2eTarget.fromName(targetName);
        const mode = E2eCommand.modeFromName(modeName);
        let flowPath: string | undefined;
        let isDryRun = false;
        let saveScriptPath: string | undefined;
        let sessionName: string | undefined;
        let timeoutMs = AgentDevice.TIMEOUT_MS;
        for (let index = 0; index < rest.length; index += 1) {
            const argument = rest[index];
            if (argument === '--dry-run') {
                isDryRun = true;
            } else if (argument === '--save-script') {
                saveScriptPath = E2eCommand.argumentValue(rest, index, argument);
                index += 1;
            } else if (argument === '--session') {
                sessionName = E2eCommand.argumentValue(rest, index, argument);
                index += 1;
            } else if (argument === '--timeout') {
                timeoutMs = E2eCommand.timeoutFrom(E2eCommand.argumentValue(rest, index, argument));
                index += 1;
            } else if (argument.startsWith('--')) {
                throw new Error(`Unknown option '${argument}'`);
            } else if (flowPath !== undefined) {
                throw new Error(`Two flows given: '${flowPath}' and '${argument}'`);
            } else {
                flowPath = argument;
            }
        }
        if (mode === 'suite' && flowPath !== undefined) {
            throw new Error(`suite takes no flow: it runs ${target.suiteFlowPattern}`);
        }
        if (mode === 'suite' && saveScriptPath !== undefined) {
            throw new Error('suite takes no --save-script: re-record one flow instead');
        }
        if (mode === 'replay' && flowPath === undefined) {
            throw new Error('replay needs the flow to run');
        }
        const flowPattern = mode === 'suite' ? target.suiteFlowPattern : (flowPath ?? environment[E2eCommand.FLOW_VARIABLE] ?? target.defaultFlowPath);

        return new E2eCommand(mode, target, flowPattern, sessionName ?? target.sessionName, timeoutMs, isDryRun, saveScriptPath);
    }

    /** Exit status of the command line: a usage error answers 2, a failing step 1. */
    public static async main(
        commandLine: readonly string[],
        projectRoot: string,
        environment: Readonly<Record<string, string | undefined>>,
    ): Promise<number> {
        if (commandLine.includes('--help')) {
            console.log(E2eCommand.USAGE);

            return 0;
        }
        let command: E2eCommand;
        try {
            command = E2eCommand.fromArguments(commandLine, environment);
        } catch (error) {
            console.error(`${(error as Error).message}\n\n${E2eCommand.USAGE}`);

            return 2;
        }
        try {
            return await command.run(projectRoot);
        } catch (error) {
            console.error((error as Error).message);

            return 1;
        }
    }

    public async run(projectRoot: string): Promise<number> {
        const secretsFilePath = path.join(projectRoot, UnlockSecret.FILE_PATH);
        const agentDevice = new AgentDevice(this.verb(), this.target, this.flowPattern, this.sessionName, this.timeoutMs, this.saveScriptPath);
        if (this.isDryRun) {
            this.printPlan(agentDevice);
            return 0;
        }
        if (!this.hasGuards()) {
            return agentDevice.run(secretsFilePath);
        }
        await StampBuild.run();
        try {
            PushGolden.run(this.target.name);
            DatabaseLogGuard.arm(this.target.name);
            const runStatus = agentDevice.run(secretsFilePath);
            if (runStatus !== 0) {
                console.log(`[e2e] agent-device failed with ${runStatus}: log and stamp checks skipped`);
                return runStatus;
            }
            const logStatus = DatabaseLogGuard.check(this.target.name);
            if (logStatus !== 0) {
                console.log(`[e2e] device log guard failed with ${logStatus}: stamp check skipped`);
                return logStatus;
            }

            return CheckBundleStamp.check(this.target.name);
        } finally {
            BuildStampFile.reset();
        }
    }

    private static argumentValue(argumentsList: readonly string[], index: number, option: string): string {
        const value = argumentsList[index + 1];
        if (value === undefined || value.startsWith('--')) {
            throw new Error(`${option} needs a value`);
        }

        return value;
    }

    private static modeFromName(name: string): E2eMode {
        if (!E2eCommand.MODES.some((mode) => mode === name)) {
            throw new Error(`Unknown mode '${name}'. Known modes: ${E2eCommand.MODES.join(', ')}`);
        }

        return name as E2eMode;
    }

    private static timeoutFrom(text: string): number {
        if (!/^[1-9]\d*$/.test(text)) {
            throw new Error(`--timeout needs a positive integer of milliseconds, got '${text}'`);
        }

        return Number(text);
    }

    private hasGuards(): boolean {
        return this.mode !== 'replay';
    }

    private printPlan(agentDevice: AgentDevice): void {
        const guards = this.hasGuards() ? 'stamp build > push golden > arm log guard > ' : '';
        const checks = this.hasGuards() ? ' > check device log > check bundle stamps' : '';
        console.log(`[e2e] dry run: target ${this.target.name}, mode ${this.mode}`);
        console.log(`[e2e] ${guards}agent-device ${agentDevice.getArguments().join(' ')}${checks}`);
        console.log(`[e2e] environment: ${AgentDevice.CONFIG_VARIABLE}=${this.target.getDeviceConfigPath()}`);
        console.log(`[e2e] environment: ${UnlockSecret.DEVICE_VARIABLE} read from ${UnlockSecret.FILE_PATH}`);
    }

    private verb(): AgentDeviceVerb {
        return this.mode === 'suite' ? 'test' : 'replay';
    }
}

if (process.argv[1] === import.meta.filename) {
    E2eCommand.main(process.argv.slice(2), Checkout.ROOT, process.env).then((status) => {
        process.exitCode = status;
    });
}
