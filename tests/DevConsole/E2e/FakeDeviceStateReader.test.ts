import { FakeDeviceStateReader } from '@/DevConsole/E2e/FakeDeviceStateReader';
import { SystemDeviceStateReader } from '@/Pipeline';
import { DeviceState, PowerReading, ThermalReading, ThermalStatus } from '@/Pipeline';

class RealReaderStandIn extends SystemDeviceStateReader {
    public nbChargingWaits = 0;
    public nbCoolingWaits = 0;

    public override async read(): Promise<DeviceState> {
        return new DeviceState(
            new ThermalReading(ThermalStatus.Nominal, 0.5, false),
            new PowerReading(false, false, 0.8),
            false,
            null,
        );
    }

    public override async whenCharging(): Promise<void> {
        this.nbChargingWaits += 1;
    }

    public override async whenCooled(): Promise<void> {
        this.nbCoolingWaits += 1;
    }
}

/** The bench's always-plugged virtual charger: the real reader reports charging. */
class PluggedRealReader extends SystemDeviceStateReader {
    public override async read(): Promise<DeviceState> {
        return new DeviceState(
            new ThermalReading(ThermalStatus.Nominal, 0.5, false),
            new PowerReading(true, false, 1),
            false,
            null,
        );
    }

    public override async whenCharging(): Promise<void> {}

    public override async whenCooled(): Promise<void> {}
}

const isResolved = async (promise: Promise<void>): Promise<boolean> => {
    let isDone = false;
    promise.then(() => {
        isDone = true;
    });
    await Promise.resolve();
    await Promise.resolve();

    return isDone;
};

describe(FakeDeviceStateReader, () => {
    it('reads the real state when nothing is simulated', async () => {
        const state = await new FakeDeviceStateReader(new RealReaderStandIn()).read();

        expect(state.thermalStatus).toBe(ThermalStatus.Nominal);
        expect(state.batteryLevel).toBe(0.8);
        expect(state.isCharging).toBe(false);
        expect(state.thermalHeadroom).toBe(0.5);
    });

    it('simulateThermalStatus overrides only the thermal status', async () => {
        const fake = new FakeDeviceStateReader(new RealReaderStandIn());

        fake.simulateThermalStatus(ThermalStatus.Severe);
        const state = await fake.read();

        expect(state.thermalStatus).toBe(ThermalStatus.Severe);
        expect(state.batteryLevel).toBe(0.8);
    });

    it('simulateBatteryLevel overrides only the battery level', async () => {
        const fake = new FakeDeviceStateReader(new RealReaderStandIn());

        fake.simulateBatteryLevel(0.01);
        const state = await fake.read();

        expect(state.batteryLevel).toBe(0.01);
        expect(state.thermalStatus).toBe(ThermalStatus.Nominal);
    });

    it('simulateChargerPlugged reports charging and releases pending waits', async () => {
        const fake = new FakeDeviceStateReader(new RealReaderStandIn());
        fake.simulateBatteryLevel(0.01);
        const wait = fake.whenCharging();

        fake.simulateChargerPlugged();

        await expect(wait).resolves.toBeUndefined();
        expect((await fake.read()).isCharging).toBe(true);
    });

    it('clearSimulation restores real readings and releases pending waits', async () => {
        const fake = new FakeDeviceStateReader(new RealReaderStandIn());
        fake.simulateThermalStatus(ThermalStatus.Critical);
        fake.simulateBatteryLevel(0.01);
        const wait = fake.whenCharging();

        fake.clearSimulation();

        await expect(wait).resolves.toBeUndefined();
        const state = await fake.read();
        expect(state.thermalStatus).toBe(ThermalStatus.Nominal);
        expect(state.batteryLevel).toBe(0.8);
    });

    it('whenCharging resolves at once when the simulated charger is plugged', async () => {
        const realReader = new RealReaderStandIn();
        const fake = new FakeDeviceStateReader(realReader);
        fake.simulateChargerPlugged();

        await fake.whenCharging();

        expect(realReader.nbChargingWaits).toBe(0);
    });

    it('whenCharging delegates to the real reader when the battery is not simulated', async () => {
        const realReader = new RealReaderStandIn();

        await new FakeDeviceStateReader(realReader).whenCharging();

        expect(realReader.nbChargingWaits).toBe(1);
    });

    it('whenCharging stays pending while a low battery is simulated', async () => {
        const realReader = new RealReaderStandIn();
        const fake = new FakeDeviceStateReader(realReader);
        fake.simulateBatteryLevel(0.01);

        expect(await isResolved(fake.whenCharging())).toBe(false);
        expect(realReader.nbChargingWaits).toBe(0);

        fake.clearSimulation();
    });

    it('whenCooled delegates to the real reader outside a thermal simulation', async () => {
        const realReader = new RealReaderStandIn();

        await new FakeDeviceStateReader(realReader).whenCooled(ThermalStatus.Severe);

        expect(realReader.nbCoolingWaits).toBe(1);
    });

    it('whenCooled resolves at once when the simulated status is already colder', async () => {
        const realReader = new RealReaderStandIn();
        const fake = new FakeDeviceStateReader(realReader);
        fake.simulateThermalStatus(ThermalStatus.Light);

        await fake.whenCooled(ThermalStatus.Severe);

        expect(realReader.nbCoolingWaits).toBe(0);
    });

    it('whenCooled stays pending until the simulated status drops strictly colder', async () => {
        const fake = new FakeDeviceStateReader(new RealReaderStandIn());
        fake.simulateThermalStatus(ThermalStatus.Severe);
        const wait = fake.whenCooled(ThermalStatus.Severe);

        // a same-level reading is not a drop
        fake.simulateThermalStatus(ThermalStatus.Severe);
        expect(await isResolved(wait)).toBe(false);

        fake.simulateThermalStatus(ThermalStatus.Light);
        await expect(wait).resolves.toBeUndefined();
    });

    it('whenCooled ignores a simulated warming-up', async () => {
        const fake = new FakeDeviceStateReader(new RealReaderStandIn());
        fake.simulateThermalStatus(ThermalStatus.Light);
        const wait = fake.whenCooled(ThermalStatus.Light);

        fake.simulateThermalStatus(ThermalStatus.Moderate);
        expect(await isResolved(wait)).toBe(false);

        fake.clearSimulation();
    });

    it('clearSimulation releases pending cooling waits so nothing hangs', async () => {
        const fake = new FakeDeviceStateReader(new RealReaderStandIn());
        fake.simulateThermalStatus(ThermalStatus.Critical);
        const wait = fake.whenCooled(ThermalStatus.Critical);

        fake.clearSimulation();

        await expect(wait).resolves.toBeUndefined();
    });

    it('simulateChargerUnplugged reports on-battery even when the real charger is plugged', async () => {
        const fake = new FakeDeviceStateReader(new PluggedRealReader());

        fake.simulateChargerUnplugged();

        expect((await fake.read()).isCharging).toBe(false);
    });

    it('simulateChargerPlugged clears the unplugged override', async () => {
        const fake = new FakeDeviceStateReader(new PluggedRealReader());
        fake.simulateChargerUnplugged();

        fake.simulateChargerPlugged();

        expect((await fake.read()).isCharging).toBe(true);
    });

    it('clearSimulation restores the real charging reading after an unplug', async () => {
        const fake = new FakeDeviceStateReader(new PluggedRealReader());
        fake.simulateChargerUnplugged();

        fake.clearSimulation();

        expect((await fake.read()).isCharging).toBe(true);
    });
});
