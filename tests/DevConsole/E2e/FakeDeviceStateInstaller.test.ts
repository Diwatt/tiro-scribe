import { Container } from '@/Core/Container';
import { StepJobThrottler } from '@/Pipeline';
import { PipelineLifecycle } from '@/Pipeline';
import { PipelineWorker } from '@/Pipeline';
import type { DeviceState } from '@/Pipeline';
import { SystemDeviceStateReader } from '@/Pipeline';
import { FakeDeviceStateInstaller } from '@/DevConsole/E2e/FakeDeviceStateInstaller';
import { FakeDeviceStateReader } from '@/DevConsole/E2e/FakeDeviceStateReader';
import { EncounterRecorder } from '@/Pipeline';
import { DeviceMonitor } from '@/ViewModel/Device/DeviceMonitor';
import type { AppLogger } from '@/Core/AppLogger';

// DeviceMonitor pulls in expo-battery (ESM): mocked, only the container rebuild is exercised
jest.mock('expo-network', () => ({
    getNetworkStateAsync: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
}));
jest.mock('expo-intent-launcher', () => ({
    ActivityAction: { WIRELESS_SETTINGS: 'android.settings.WIRELESS_SETTINGS' },
    openSettings: jest.fn(async () => {}),
}));

class ReaderStandIn extends SystemDeviceStateReader {
    public override async read(): Promise<DeviceState> {
        throw new Error('the stand-in never reads');
    }

    public override async whenCharging(): Promise<void> {}

    public override async whenCooled(): Promise<void> {}
}

class LifecycleStandIn {
    public nbStops = 0;
    public nbStarts = 0;

    public async stop(): Promise<void> {
        this.nbStops += 1;
    }

    public async start(): Promise<void> {
        this.nbStarts += 1;
    }
}

const makeLogger = (): AppLogger =>
    ({
        debug: () => undefined,
        info: () => undefined,
        warn: () => undefined,
        error: () => undefined,
    }) as unknown as AppLogger;

describe(FakeDeviceStateInstaller, () => {
    const realReader = new ReaderStandIn();
    const lifecycle = new LifecycleStandIn();
    let nbThrottleBuilds = 0;

    beforeEach(() => {
        lifecycle.nbStops = 0;
        lifecycle.nbStarts = 0;
        nbThrottleBuilds = 0;
        Container.register(SystemDeviceStateReader, () => realReader as unknown as SystemDeviceStateReader);
        Container.register(PipelineLifecycle, () => lifecycle as unknown as PipelineLifecycle);
        Container.register(StepJobThrottler, () => {
            nbThrottleBuilds += 1;

            return { stepJobThrottler: `build-${nbThrottleBuilds}` } as unknown as StepJobThrottler;
        });
        Container.register(PipelineWorker, () => ({}) as unknown as PipelineWorker);
        Container.register(DeviceMonitor, () => ({}) as unknown as DeviceMonitor);
        Container.register(EncounterRecorder, () => ({}) as unknown as EncounterRecorder);

        // Resolve once: the installer must rebuild instances built before it ran.
        Container.get(StepJobThrottler);
        Container.get(PipelineWorker);
        Container.get(DeviceMonitor);
        Container.get(EncounterRecorder);
    });

    it('stops the lifecycle, registers the fake reader and rebuilds the chain', async () => {
        const installer = new FakeDeviceStateInstaller(makeLogger());
        const buildsBefore = nbThrottleBuilds;
        const stopsBefore = lifecycle.nbStops;

        const fake = await installer.install();

        expect(fake).toBeInstanceOf(FakeDeviceStateReader);
        expect(Container.get(SystemDeviceStateReader)).toBe(fake);
        expect(Container.get(StepJobThrottler)).not.toBeNull();
        expect(nbThrottleBuilds).toBe(buildsBefore + 1);
        expect(lifecycle.nbStops).toBe(stopsBefore + 1);
        expect(lifecycle.nbStarts).toBe(stopsBefore + 1);
    });

    it('uninstall hands the captured real reader back and rebuilds the chain again', async () => {
        const installer = new FakeDeviceStateInstaller(makeLogger());
        await installer.install();

        await installer.uninstall();

        expect(Container.get(SystemDeviceStateReader)).toBe(realReader);
        expect(Container.get(SystemDeviceStateReader)).not.toBeInstanceOf(FakeDeviceStateReader);
    });

    it('the installed fake resolves charging waits once the charger is plugged', async () => {
        const installer = new FakeDeviceStateInstaller(makeLogger());
        const fake = await installer.install();

        fake.simulateChargerPlugged();
        await expect(fake.whenCharging()).resolves.toBeUndefined();

        await installer.uninstall();
    });

    it('refuses a second install while a fake is installed', async () => {
        const installer = new FakeDeviceStateInstaller(makeLogger());
        await installer.install();

        await expect(installer.install()).rejects.toMatchObject({ code: 'FAKE_ALREADY_INSTALLED' });

        await installer.uninstall();
    });

    it('uninstall without a prior install is a no-op', async () => {
        const installer = new FakeDeviceStateInstaller(makeLogger());
        const stopsBefore = lifecycle.nbStops;

        await installer.uninstall();

        expect(lifecycle.nbStops).toBe(stopsBefore);
    });

    it('runWithFake installs the fake for the action and uninstalls it after', async () => {
        const installer = new FakeDeviceStateInstaller(makeLogger());

        const result = await installer.runWithFake(async (fake) => {
            fake.simulateBatteryLevel(0.01);

            return Container.get(SystemDeviceStateReader);
        });

        expect(result).toBeInstanceOf(FakeDeviceStateReader);
        expect(Container.get(SystemDeviceStateReader)).toBe(realReader);
    });

    it('runWithFake uninstalls even when the scenario action throws', async () => {
        const installer = new FakeDeviceStateInstaller(makeLogger());

        await expect(
            installer.runWithFake(async () => {
                throw new Error('the scenario exploded mid-run');
            }),
        ).rejects.toThrow('the scenario exploded mid-run');

        expect(Container.get(SystemDeviceStateReader)).toBe(realReader);
    });
});
