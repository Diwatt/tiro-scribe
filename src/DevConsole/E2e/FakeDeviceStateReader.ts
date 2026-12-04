import type { DeviceStateReader } from '@/Pipeline';
import { DeviceState, type ThermalStatus } from '@/Pipeline';

/**
 * Test double over the real {@link DeviceStateReader}: overrides thermal status, battery level and charger state
 * on demand, and reads everything else from the phone. Plugging the simulated charger releases pending
 * `whenCharging()` waits like the real event would.
 */
export class FakeDeviceStateReader implements DeviceStateReader {
    private batteryLevelOverride: number | null = null;
    private isChargerPluggedOverride = false;
    private isChargerUnpluggedOverride = false;
    private pendingChargingWaits: Array<() => void> = [];
    private thermalStatusOverride: ThermalStatus | null = null;

    public constructor(private readonly realReader: DeviceStateReader) {}

    public simulateThermalStatus(status: ThermalStatus): void {
        this.thermalStatusOverride = status;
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

    /** Back to real readings; pending charging waits are released so nothing hangs. */
    public clearSimulation(): void {
        this.thermalStatusOverride = null;
        this.batteryLevelOverride = null;
        this.isChargerPluggedOverride = false;
        this.isChargerUnpluggedOverride = false;
        this.releaseChargingWaits();
    }

    public async read(): Promise<DeviceState> {
        const state = await this.realReader.read();

        return new DeviceState(
            this.thermalStatusOverride ?? state.thermalStatus,
            state.thermalHeadroom,
            state.isThermalHeadroomMeasured,
            state.isRecordingInProgress,
            this.isChargerUnpluggedOverride ? false : this.isChargerPluggedOverride || state.isCharging,
            state.isPowerSaverActive,
            this.batteryLevelOverride ?? state.batteryLevel,
            state.memory,
        );
    }

    public async whenCharging(): Promise<void> {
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

    private releaseChargingWaits(): void {
        const waits = this.pendingChargingWaits;
        this.pendingChargingWaits = [];
        for (const release of waits) {
            release();
        }
    }
}
