import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { E2eCommand } from '../../../scripts/E2e/E2eCommand';
import { E2eTarget } from '../../../scripts/E2e/E2eTarget';
import { UnlockSecret } from '../../../scripts/E2e/UnlockSecret';
import { BuildStampFile } from '../../../scripts/E2e/BuildStampFile';
import { CheckBundleStamp } from '../../../scripts/E2e/CheckBundleStamp';
import { DatabaseLogGuard } from '../../../scripts/E2e/DatabaseLogGuard';
import { PushGolden } from '../../../scripts/E2e/PushGolden';
import { StampBuild } from '../../../scripts/E2e/StampBuild';

jest.mock('node:child_process', () => ({ spawnSync: jest.fn(), execFileSync: jest.fn() }));
jest.mock('../../../scripts/Checkout', () => ({ Checkout: { ROOT: '/virtual-checkout' } }));
jest.mock('../../../scripts/E2e/StampBuild', () => ({ StampBuild: { run: jest.fn() } }));
jest.mock('../../../scripts/E2e/PushGolden', () => ({ PushGolden: { run: jest.fn() } }));
jest.mock('../../../scripts/E2e/DatabaseLogGuard', () => ({ DatabaseLogGuard: { arm: jest.fn(), check: jest.fn() } }));
jest.mock('../../../scripts/E2e/CheckBundleStamp', () => ({ CheckBundleStamp: { check: jest.fn() } }));
jest.mock('../../../scripts/E2e/BuildStampFile', () => ({ BuildStampFile: { reset: jest.fn() } }));

const spawnSyncMock = spawnSync as unknown as jest.Mock;

const spawnResult = (status: number) => ({
    pid: 1,
    output: [],
    stdout: Buffer.alloc(0),
    stderr: Buffer.alloc(0),
    status,
    signal: null,
});

describe(E2eCommand, () => {
    let projectRoot: string;
    let steps: string[];

    beforeEach(() => {
        projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tiro-e2e-'));
        fs.mkdirSync(path.join(projectRoot, '.agents'));
        fs.writeFileSync(path.join(projectRoot, UnlockSecret.FILE_PATH), 'ARGENT_SECRET_DEV_UNLOCK="master pass"\n');
        steps = [];
    });

    afterEach(() => {
        fs.rmSync(projectRoot, { recursive: true, force: true });
    });

    // Every guard step passes and writes its name in order.
    const recordCleanRun = (): void => {
        jest.mocked(StampBuild.run).mockImplementation(async () => {
            steps.push('stamp');
        });
        jest.mocked(PushGolden.run).mockImplementation(() => {
            steps.push('golden');
        });
        jest.mocked(DatabaseLogGuard.arm).mockImplementation(() => {
            steps.push('arm');
        });
        spawnSyncMock.mockImplementation(() => {
            steps.push('agent-device');

            return spawnResult(0);
        });
        jest.mocked(DatabaseLogGuard.check).mockImplementation(() => {
            steps.push('log check');

            return 0;
        });
        jest.mocked(CheckBundleStamp.check).mockImplementation(() => {
            steps.push('stamp check');

            return 0;
        });
        jest.mocked(BuildStampFile.reset).mockImplementation(() => {
            steps.push('reset');
        });
    };

    describe('fromArguments', () => {
        it('runs the suite of the Android target with its session and budget', () => {
            expect(E2eCommand.fromArguments(['android', 'suite'], {})).toEqual({
                mode: 'suite',
                target: E2eTarget.ANDROID,
                flowPattern: 'e2e/flows/*.ad',
                sessionName: 'tiro-e2e',
                timeoutMs: 700000,
                isDryRun: false,
            });
        });

        it('runs the suite of the iOS target with its own flows and session', () => {
            const command = E2eCommand.fromArguments(['ios', 'suite'], {});

            expect(command.target).toBe(E2eTarget.IOS);
            expect(command.flowPattern).toBe('e2e/flows/ios/*.ad');
            expect(command.sessionName).toBe('tiro-e2e-ios');
        });

        it('replays the default flow of the target when none is given', () => {
            expect(E2eCommand.fromArguments(['android', 'flow'], {}).flowPattern).toBe('e2e/flows/a-extract-x10.ad');
            expect(E2eCommand.fromArguments(['ios', 'flow'], {}).flowPattern).toBe('e2e/flows/ios/a-complete-transcription.ad');
        });

        it('replays the flow given as argument', () => {
            expect(E2eCommand.fromArguments(['android', 'flow', 'e2e/flows/f.ad'], {}).flowPattern).toBe('e2e/flows/f.ad');
        });

        it('replays the flow of E2E_FLOW when no flow is given', () => {
            expect(E2eCommand.fromArguments(['android', 'flow'], { E2E_FLOW: 'e2e/flows/b.ad' }).flowPattern).toBe('e2e/flows/b.ad');
        });

        it('prefers the flow given as argument over E2E_FLOW', () => {
            const command = E2eCommand.fromArguments(['android', 'flow', 'e2e/flows/a.ad'], { E2E_FLOW: 'e2e/flows/b.ad' });

            expect(command.flowPattern).toBe('e2e/flows/a.ad');
        });

        it('names the session of the target unless one is given', () => {
            expect(E2eCommand.fromArguments(['android', 'flow'], {}).sessionName).toBe('tiro-e2e');
            expect(E2eCommand.fromArguments(['android', 'flow', '--session', 'tiro-onboard'], {}).sessionName).toBe('tiro-onboard');
        });

        it('uses the default budget unless one is given', () => {
            expect(E2eCommand.fromArguments(['android', 'flow'], {}).timeoutMs).toBe(700000);
            expect(E2eCommand.fromArguments(['android', 'flow', '--timeout', '900000'], {}).timeoutMs).toBe(900000);
        });

        it('accepts the options after the flow and before it alike', () => {
            const after = E2eCommand.fromArguments(
                ['android', 'flow', 'e2e/flows/f.ad', '--session', 'tiro-onboard', '--timeout', '900000'],
                {},
            );
            const before = E2eCommand.fromArguments(
                ['android', 'flow', '--timeout', '900000', 'e2e/flows/f.ad', '--session', 'tiro-onboard'],
                {},
            );

            expect(after).toEqual(before);
            expect(after.flowPattern).toBe('e2e/flows/f.ad');
            expect(after.sessionName).toBe('tiro-onboard');
        });

        it('marks the command as a dry run', () => {
            expect(E2eCommand.fromArguments(['android', 'suite', '--dry-run'], {}).isDryRun).toBe(true);
            expect(E2eCommand.fromArguments(['android', 'suite'], {}).isDryRun).toBe(false);
        });

        it('replays one bare flow in replay mode', () => {
            expect(E2eCommand.fromArguments(['android', 'replay', 'e2e/flows/f.ad', '--session', 'tiro-onboard'], {})).toEqual({
                mode: 'replay',
                target: E2eTarget.ANDROID,
                flowPattern: 'e2e/flows/f.ad',
                sessionName: 'tiro-onboard',
                timeoutMs: 700000,
                isDryRun: false,
            });
        });

        it('arms the re-record of a guarded flow with the save-script path', () => {
            const command = E2eCommand.fromArguments(
                ['android', 'flow', 'e2e/flows/f.ad', '--save-script', 'e2e/flows/f.ad'],
                {},
            );

            expect(command.saveScriptPath).toBe('e2e/flows/f.ad');
            expect(command.mode).toBe('flow');
        });

        it('refuses a save-script on the suite', () => {
            expect(() => E2eCommand.fromArguments(['android', 'suite', '--save-script', 'e2e/flows/f.ad'], {})).toThrow(
                'suite takes no --save-script: re-record one flow instead',
            );
        });

        it('refuses an unknown target', () => {
            expect(() => E2eCommand.fromArguments(['windows', 'suite'], {})).toThrow(
                "Unknown target 'windows'. Known targets: android, pixel, ios",
            );
        });

        it('refuses an unknown mode', () => {
            expect(() => E2eCommand.fromArguments(['android', 'run'], {})).toThrow(
                "Unknown mode 'run'. Known modes: suite, flow, replay",
            );
        });

        it('refuses a flow given to the suite', () => {
            expect(() => E2eCommand.fromArguments(['android', 'suite', 'e2e/flows/f.ad'], {})).toThrow(
                'suite takes no flow: it runs e2e/flows/*.ad',
            );
        });

        it('refuses a replay without flow', () => {
            expect(() => E2eCommand.fromArguments(['android', 'replay'], {})).toThrow('replay needs the flow to run');
        });

        it('refuses an unknown option', () => {
            expect(() => E2eCommand.fromArguments(['android', 'flow', '--verbose'], {})).toThrow("Unknown option '--verbose'");
        });

        it('refuses an option without value', () => {
            expect(() => E2eCommand.fromArguments(['android', 'flow', '--session'], {})).toThrow('--session needs a value');
            expect(() => E2eCommand.fromArguments(['android', 'flow', '--session', '--dry-run'], {})).toThrow('--session needs a value');
            expect(() => E2eCommand.fromArguments(['android', 'flow', '--timeout'], {})).toThrow('--timeout needs a value');
        });

        it('refuses a timeout that is not a positive integer', () => {
            for (const timeout of ['abc', '0', '-5', '1.5']) {
                expect(() => E2eCommand.fromArguments(['android', 'flow', '--timeout', timeout], {})).toThrow(
                    `--timeout needs a positive integer of milliseconds, got '${timeout}'`,
                );
            }
        });

        it('refuses two flows', () => {
            expect(() => E2eCommand.fromArguments(['android', 'flow', 'e2e/flows/a.ad', 'e2e/flows/b.ad'], {})).toThrow(
                "Two flows given: 'e2e/flows/a.ad' and 'e2e/flows/b.ad'",
            );
        });
    });

    describe('run', () => {
        it('runs a bare replay through agent-device only', async () => {
            recordCleanRun();
            const command = E2eCommand.fromArguments(['android', 'replay', 'e2e/flows/f.ad'], {});

            expect(await command.run(projectRoot)).toBe(0);
            expect(steps).toEqual(['agent-device']);
        });

        it('chains the guards around a scenario run and resets the stamp', async () => {
            recordCleanRun();
            const command = E2eCommand.fromArguments(['android', 'flow'], {});

            expect(await command.run(projectRoot)).toBe(0);
            expect(steps).toEqual(['stamp', 'golden', 'arm', 'agent-device', 'log check', 'stamp check', 'reset']);
            expect(jest.mocked(PushGolden.run)).toHaveBeenCalledWith('android');
            expect(jest.mocked(DatabaseLogGuard.arm)).toHaveBeenCalledWith('android');
            expect(jest.mocked(DatabaseLogGuard.check)).toHaveBeenCalledWith('android');
            expect(jest.mocked(CheckBundleStamp.check)).toHaveBeenCalledWith('android');
        });

        it('hands the iOS platform to the guards', async () => {
            recordCleanRun();

            await E2eCommand.fromArguments(['ios', 'flow'], {}).run(projectRoot);

            expect(jest.mocked(PushGolden.run)).toHaveBeenCalledWith('ios');
            expect(jest.mocked(CheckBundleStamp.check)).toHaveBeenCalledWith('ios');
        });

        it('hands the pixel platform to the guards', async () => {
            recordCleanRun();

            await E2eCommand.fromArguments(['pixel', 'flow'], {}).run(projectRoot);

            expect(jest.mocked(PushGolden.run)).toHaveBeenCalledWith('pixel');
            expect(jest.mocked(DatabaseLogGuard.arm)).toHaveBeenCalledWith('pixel');
            expect(jest.mocked(CheckBundleStamp.check)).toHaveBeenCalledWith('pixel');
        });

        it('reads the unlock secret under the project root', async () => {
            recordCleanRun();

            await E2eCommand.fromArguments(['android', 'replay', 'e2e/flows/f.ad'], {}).run(projectRoot);

            const options = spawnSyncMock.mock.calls[0][2] as { env: NodeJS.ProcessEnv };
            expect(options.env.AD_VAR_UNLOCK_SECRET).toBe('master pass');
        });

        it('skips both checks and answers the agent-device status when the run fails', async () => {
            recordCleanRun();
            spawnSyncMock.mockImplementation(() => {
                steps.push('agent-device');

                return spawnResult(4);
            });
            jest.spyOn(console, 'log').mockImplementation(() => undefined);

            expect(await E2eCommand.fromArguments(['android', 'suite'], {}).run(projectRoot)).toBe(4);
            expect(steps).toEqual(['stamp', 'golden', 'arm', 'agent-device', 'reset']);
        });

        it('skips the stamp check and answers 1 when the log guard fails', async () => {
            recordCleanRun();
            jest.mocked(DatabaseLogGuard.check).mockImplementation(() => {
                steps.push('log check');

                return 1;
            });
            jest.spyOn(console, 'log').mockImplementation(() => undefined);

            expect(await E2eCommand.fromArguments(['android', 'suite'], {}).run(projectRoot)).toBe(1);
            expect(steps).toEqual(['stamp', 'golden', 'arm', 'agent-device', 'log check', 'reset']);
        });

        it('answers the status of the stamp check', async () => {
            recordCleanRun();
            jest.mocked(CheckBundleStamp.check).mockImplementation(() => {
                steps.push('stamp check');

                return 1;
            });

            expect(await E2eCommand.fromArguments(['android', 'suite'], {}).run(projectRoot)).toBe(1);
            expect(steps).toEqual(['stamp', 'golden', 'arm', 'agent-device', 'log check', 'stamp check', 'reset']);
        });

        it('resets the stamp when a guard step throws', async () => {
            recordCleanRun();
            jest.mocked(PushGolden.run).mockImplementation(() => {
                throw new Error('adb offline');
            });

            await expect(E2eCommand.fromArguments(['android', 'suite'], {}).run(projectRoot)).rejects.toThrow('adb offline');
            expect(steps).toEqual(['stamp', 'reset']);
        });

        it('prints the guarded plan and touches nothing on a dry run', async () => {
            recordCleanRun();
            const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);

            expect(await E2eCommand.fromArguments(['android', 'suite', '--dry-run'], {}).run(projectRoot)).toBe(0);
            expect(steps).toEqual([]);
            expect(log.mock.calls.map((lines) => lines.join(' '))).toEqual([
                '[e2e] dry run: target android, mode suite',
                '[e2e] stamp build > push golden > arm log guard > agent-device test e2e/flows/*.ad --session tiro-e2e --timeout 700000 --artifacts-dir test-artifacts --fail-fast > check device log > check bundle stamps',
                '[e2e] environment: AGENT_DEVICE_CONFIG=agent-device.android.json',
                '[e2e] environment: AD_VAR_UNLOCK_SECRET read from .agents/secrets.env',
            ]);
        });

        it('prints the bare plan of a dry replay', async () => {
            recordCleanRun();
            const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);

            await E2eCommand.fromArguments(['ios', 'replay', 'e2e/flows/ios/f.ad', '--dry-run'], {}).run(projectRoot);

            expect(log.mock.calls.map((lines) => lines.join(' '))).toEqual([
                '[e2e] dry run: target ios, mode replay',
                '[e2e] agent-device replay e2e/flows/ios/f.ad --session tiro-e2e-ios --timeout 700000',
                '[e2e] environment: AGENT_DEVICE_CONFIG=agent-device.ios.json',
                '[e2e] environment: AD_VAR_UNLOCK_SECRET read from .agents/secrets.env',
            ]);
        });
    });

    describe('main', () => {
        it('prints the usage for --help and answers 0', async () => {
            const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);

            expect(await E2eCommand.main(['android', 'suite', '--help'], projectRoot, {})).toBe(0);

            expect(log).toHaveBeenCalledWith(E2eCommand.USAGE);
        });

        it('prints the reason and the usage of a usage error and answers 2', async () => {
            const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

            expect(await E2eCommand.main(['android', 'run'], projectRoot, {})).toBe(2);

            expect(error).toHaveBeenCalledWith(`Unknown mode 'run'. Known modes: suite, flow, replay\n\n${E2eCommand.USAGE}`);
        });

        it('prints the reason of a failing step and answers 1', async () => {
            recordCleanRun();
            jest.mocked(PushGolden.run).mockImplementation(() => {
                throw new Error('adb offline');
            });
            const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

            expect(await E2eCommand.main(['android', 'suite'], projectRoot, {})).toBe(1);

            expect(error).toHaveBeenCalledWith('adb offline');
        });

        it('answers the status of the run', async () => {
            recordCleanRun();
            spawnSyncMock.mockImplementation(() => spawnResult(5));

            expect(await E2eCommand.main(['android', 'replay', 'e2e/flows/f.ad'], projectRoot, {})).toBe(5);
        });
    });
});
