import { HeavyTask } from '../HeavyTask.ts';
import { E2eTarget } from './E2eTarget.ts';
import { UnlockSecret } from './UnlockSecret.ts';

export type AgentDeviceVerb = 'test' | 'replay';

/**
 * AgentDevice - one agent-device run against a target: `test` runs the suite glob
 * (fail fast, artifacts kept), `replay` runs one flow. The device comes from the
 * pin file of the target (AGENT_DEVICE_CONFIG), the unlock secret from the secrets
 * file (AD_VAR_UNLOCK_SECRET); the exit status of the command is the answer.
 */
export class AgentDevice {
    public static readonly COMMAND = 'agent-device';
    public static readonly CONFIG_VARIABLE = 'AGENT_DEVICE_CONFIG';
    public static readonly SUITE_ARGUMENTS: readonly string[] = ['--artifacts-dir', 'test-artifacts', '--fail-fast'];
    public static readonly TIMEOUT_MS = 700000;

    private readonly flowPattern: string;
    private readonly saveScriptPath?: string;
    private readonly sessionName: string;
    private readonly target: E2eTarget;
    private readonly timeoutMs: number;
    private readonly verb: AgentDeviceVerb;

    public constructor(
        verb: AgentDeviceVerb,
        target: E2eTarget,
        flowPattern: string,
        sessionName: string,
        timeoutMs: number,
        saveScriptPath?: string,
    ) {
        this.verb = verb;
        this.target = target;
        this.flowPattern = flowPattern;
        this.sessionName = sessionName;
        this.timeoutMs = timeoutMs;
        this.saveScriptPath = saveScriptPath;
    }

    public getArguments(): string[] {
        const suiteArguments = this.verb === 'test' ? AgentDevice.SUITE_ARGUMENTS : [];
        const saveScriptArguments = this.saveScriptPath === undefined ? [] : ['--save-script', this.saveScriptPath, '--force'];

        return [
            this.verb,
            this.flowPattern,
            '--session',
            this.sessionName,
            '--timeout',
            String(this.timeoutMs),
            ...saveScriptArguments,
            ...suiteArguments,
        ];
    }

    /** The exit status of the command, 1 when a signal killed it. */
    public run(secretsFilePath: string): number {
        return HeavyTask.exec(AgentDevice.COMMAND, this.getArguments(), { env: this.environment(secretsFilePath) });
    }

    private environment(secretsFilePath: string): NodeJS.ProcessEnv {
        return {
            ...process.env,
            [AgentDevice.CONFIG_VARIABLE]: this.target.getDeviceConfigPath(),
            [UnlockSecret.DEVICE_VARIABLE]: UnlockSecret.read(secretsFilePath),
        };
    }
}
