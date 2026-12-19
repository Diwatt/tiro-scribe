import { SystemDeviceStateReader } from '@/Pipeline';
import { DeviceState, type ThermalStatus, ThermalStatusMapper } from '@/Pipeline';

/** A cooling wait the simulation holds until the thermal status drops
 * strictly colder than the status the wait armed on. */
interface PendingCoolingWait {
    fromStatus: ThermalStatus;
    release: () => void;
}

/**
 * Test double over the real {@link DeviceStateReader}: overrides thermal status, battery level and charger state
 * on demand, and reads everything else from the phone. Plugging the simulated charger releases pending
 * `whenCharging()` waits like the real event would, and a simulated thermal status strictly colder than a
 * pending `whenCooled()` one releases it like the native drop event would.
 */
export class FakeDeviceStateReader extends SystemDeviceStateReader {
    private batteryLevelOverride: number | null = null;
    private isChargerPluggedOverride = false;
    private isChargerUnpluggedOverride = false;
    private pendingChargingWaits: Array<() => void> = [];
    private pendingCoolingWaits: PendingCoolingWait[] = [];
    private thermalStatusOverride: ThermalStatus | null = null;

    public constructor(private readonly realReader: SystemDeviceStateReader) {
        super();
    }

    /** Simulates the thermal status: a status strictly colder than a pending
     * cooling wait releases it, like the native level event would. */
    public simulateThermalStatus(status: ThermalStatus): void {
        this.thermalStatusOverride = status;
        this.releaseCoolingWaitsBelow(status);
    }

    public simulateBatteryLevel(level: number): void {
        this.batteryLevelOverride = level;
    }

    /** Simulates the charger unplugged: the readings report on-battery even
     * when the bench's virtual charger stays plugged, so the battery holds
     * can publish. Only the fake's reading changes, not the device. */
    public simulateChargerUnplugged(): void {
        this.isChargerUnpluggedOverride = true;
        this.isChargerPluggedOverride = false;
    }

    /** Releases the current and future charging waits. */
    public simulateChargerPlugged(): void {
        this.isChargerUnpluggedOverride = false;
        this.isChargerPluggedOverride = true;
        this.releaseChargingWaits();
    }

    /** Back to real readings; pending charging and cooling waits are released so nothing hangs. */
    public clearSimulation(): void {
        this.thermalStatusOverride = null;
        this.batteryLevelOverride = null;
        this.isChargerPluggedOverride = false;
        this.isChargerUnpluggedOverride = false;
        this.releaseChargingWaits();
        this.releaseCoolingWaitsBelow(null);
    }

    public override async read(): Promise<DeviceState> {
        const state = await this.realReader.read();
        let simulated = state;
        if (this.thermalStatusOverride !== null) {
            simulated = simulated.withThermalStatus(this.thermalStatusOverride);
        }
        if (this.batteryLevelOverride !== null) {
            simulated = simulated.withBatteryLevel(this.batteryLevelOverride);
        }
        if (this.isChargerUnpluggedOverride) {
            simulated = simulated.withCharging(false);
        } else if (this.isChargerPluggedOverride) {
            simulated = simulated.withCharging(true);
        }

        return simulated;
    }

    public override async whenCharging(): Promise<void> {
        if (this.isChargerPluggedOverride) {
            return;
        }
        const isSimulatingBattery = this.batteryLevelOverride !== null || this.pendingChargingWaits.length > 0;
        if (!isSimulatingBattery) {
            return this.realReader.whenCharging();
        }

        return new Promise<void>((resolve) => {
            this.pendingChargingWaits.push(resolve);
        });
    }

    /** Resolves when the simulated thermal status drops strictly colder than
     * fromStatus, delegating to the real reader outside a thermal simulation. */
    public override whenCooled(fromStatus: ThermalStatus, signal?: AbortSignal): Promise<void> {
        if (this.thermalStatusOverride === null) {
            return this.realReader.whenCooled(fromStatus, signal);
        }
        if (ThermalStatusMapper.isColderThan(this.thermalStatusOverride, fromStatus)) {
            return Promise.resolve();
        }

        return new Promise<void>((resolve) => {
            const wait: PendingCoolingWait = { fromStatus, release: resolve };
            this.pendingCoolingWaits.push(wait);
            signal?.addEventListener(
                'abort',
                () => {
                    this.pendingCoolingWaits = this.pendingCoolingWaits.filter((pending) => pending !== wait);
                },
                { once: true },
            );
        });
    }

    private releaseChargingWaits(): void {
        const waits = this.pendingChargingWaits;
        this.pendingChargingWaits = [];
        for (const release of waits) {
            release();
        }
    }

    /** Releases every pending cooling wait the given status cools past - null
     * releases all of them (the simulation ended, nothing may hang). */
    private releaseCoolingWaitsBelow(status: ThermalStatus | null): void {
        const released = this.pendingCoolingWaits.filter(
            (wait) => status === null || ThermalStatusMapper.isColderThan(status, wait.fromStatus),
        );
        this.pendingCoolingWaits = this.pendingCoolingWaits.filter((wait) => !released.includes(wait));
        for (const wait of released) {
            wait.release();
        }
    }
}
