import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AgentDevice } from '../../../scripts/E2e/AgentDevice';
import { E2eTarget } from '../../../scripts/E2e/E2eTarget';

jest.mock('node:child_process', () => ({ spawnSync: jest.fn() }));

const spawnSyncMock = spawnSync as unknown as jest.Mock;

describe(AgentDevice, () => {
    let secretsFilePath: string;

    beforeEach(() => {
        const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tiro-agent-device-'));
        secretsFilePath = path.join(directory, 'secrets.env');
        fs.writeFileSync(secretsFilePath, 'ARGENT_SECRET_DEV_UNLOCK="master pass"\n');
    });

    afterEach(() => {
        fs.rmSync(path.dirname(secretsFilePath), { recursive: true, force: true });
    });

    const spawnResult = (status: number | null) => ({
        pid: 1,
        output: [],
        stdout: Buffer.alloc(0),
        stderr: Buffer.alloc(0),
        status,
        signal: status === null ? 'SIGTERM' : null,
    });

    it('runs a suite with test, fail fast and artifacts kept', () => {
        const agentDevice = new AgentDevice('test', E2eTarget.ANDROID, 'e2e/flows/*.ad', 'tiro-e2e', 700000);

        expect(agentDevice.getArguments()).toEqual([
            'test',
            'e2e/flows/*.ad',
            '--session',
            'tiro-e2e',
            '--timeout',
            '700000',
            '--artifacts-dir',
            'test-artifacts',
            '--fail-fast',
        ]);
    });

    it('runs one flow with replay and no suite argument', () => {
        const agentDevice = new AgentDevice('replay', E2eTarget.IOS, 'e2e/flows/ios/a.ad', 'tiro-e2e-ios', 900000);

        expect(agentDevice.getArguments()).toEqual([
            'replay',
            'e2e/flows/ios/a.ad',
            '--session',
            'tiro-e2e-ios',
            '--timeout',
            '900000',
        ]);
    });

    it('arms the re-record of one flow with the save-script path', () => {
        const agentDevice = new AgentDevice('replay', E2eTarget.ANDROID, 'e2e/flows/a.ad', 'tiro-e2e', 700000, 'e2e/flows/a.ad');

        expect(agentDevice.getArguments()).toEqual([
            'replay',
            'e2e/flows/a.ad',
            '--session',
            'tiro-e2e',
            '--timeout',
            '700000',
            '--save-script',
            'e2e/flows/a.ad',
            '--force',
        ]);
    });

    it('hands the device pin and the unlock secret to agent-device and answers its status', () => {
        spawnSyncMock.mockReturnValue(spawnResult(3));
        const agentDevice = new AgentDevice('replay', E2eTarget.ANDROID, 'e2e/flows/a.ad', 'tiro-e2e', 700000);

        expect(agentDevice.run(secretsFilePath)).toBe(3);
        expect(spawnSyncMock).toHaveBeenCalledWith(
            'agent-device',
            ['replay', 'e2e/flows/a.ad', '--session', 'tiro-e2e', '--timeout', '700000'],
            {
                stdio: 'inherit',
                env: expect.objectContaining({
                    AGENT_DEVICE_CONFIG: 'agent-device.android.json',
                    AD_VAR_UNLOCK_SECRET: 'master pass',
                }),
            },
        );
    });

    it('lets agent-device inherit the environment of the host', () => {
        spawnSyncMock.mockReturnValue(spawnResult(0));
        new AgentDevice('replay', E2eTarget.IOS, 'e2e/flows/ios/a.ad', 'tiro-e2e-ios', 700000).run(secretsFilePath);

        const options = spawnSyncMock.mock.calls[0][2] as { env: NodeJS.ProcessEnv };
        expect(options.env.PATH).toBe(process.env.PATH);
        expect(options.env.AGENT_DEVICE_CONFIG).toBe('agent-device.ios.json');
    });

    it('answers 1 when a signal killed agent-device', () => {
        spawnSyncMock.mockReturnValue(spawnResult(null));
        const agentDevice = new AgentDevice('replay', E2eTarget.ANDROID, 'e2e/flows/a.ad', 'tiro-e2e', 700000);

        expect(agentDevice.run(secretsFilePath)).toBe(1);
    });
});
