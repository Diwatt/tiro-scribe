import { type DeviceStatus, DeviceStatusModule } from 'device-status';
import * as Battery from 'expo-battery';
import { Container } from '@/Core/Container';
import { SystemClock } from '@/Pipeline/SystemClock';
import type { Clock } from '../Clock';
import { ActiveRecordingTracker } from './ActiveRecordingTracker';
import { ChargerAwaiter } from './ChargerAwaiter';
import { ThermalDropAwaiter } from './ThermalDropAwaiter';
import { ThermalStatusMapper } from './ThermalStatusMapper';
import { DeviceMemory } from './Value/DeviceMemory';
import { DeviceState } from './Value/DeviceState';
import { ThermalStatus } from './Value/ThermalStatus';

/**
 * SystemDeviceStateReader - the DeviceStateReader implementation: thermal level and
 * headroom plus the memory reading from the device-status native module,
 * charging, power saver and battery level from expo-battery, the recording
 * state from ActiveRecordingTracker. The native side rate-limits the measured headroom
 * (at most one system call per second), so a state per job stays cheap; failing
 * readings land as null (unknown - never blocks). The reading is pulled per
 * job; expo-battery also ships Battery.addBatteryLevelListener (iOS and
 * Android, docs.expo.dev/versions/latest/sdk/battery) if a cached state ever
 * needs push updates - the per-job pull makes it unnecessary today.
 */
export class SystemDeviceStateReader {
    /** The guard delay of whenCharging when the platform listener is
     * unavailable: the waiting job re-asks after it. */
    private static readonly CHARGING_WAIT_FALLBACK_MS = 30000;

    public constructor(
        // SAFETY: defaults are the production collaborators; tests inject fakes
        private readonly recordingStatus: ActiveRecordingTracker = new ActiveRecordingTracker(),
        private readonly deviceStatus: DeviceStatus = DeviceStatusModule,
        private readonly clock: Clock = new SystemClock(),
    ) {}

    public async read(): Promise<DeviceState> {
        const [thermalReading, memoryReading, powerState, batteryLevel] = await Promise.all([
            this.deviceStatus.getSnapshot().catch(() => null),
            this.deviceStatus.getMemoryStatus().catch(() => null),
            Battery.getPowerStateAsync().catch(() => null),
            Battery.getBatteryLevelAsync().catch(() => -1),
        ]);

        return new DeviceState(
            thermalReading === null ? ThermalStatus.Unknown : ThermalStatusMapper.toThermalStatus(thermalReading.level),
            thermalReading?.headroom ?? null,
            thermalReading?.isHeadroomMeasured ?? false,
            this.recordingStatus.isRecordingInProgress(),
            powerState !== null && SystemDeviceStateReader.isCharging(powerState.batteryState),
            powerState?.lowPowerMode === true,
            SystemDeviceStateReader.getBatteryLevelOf(batteryLevel),
            memoryReading == null
                ? null
                : new DeviceMemory(
                      memoryReading.availableBytes,
                      memoryReading.totalBytes,
                      memoryReading.isLowRamDevice,
                      memoryReading.isUnderMemoryPressure,
                  ),
        );
    }

    /** Resolves once the phone is charging (checked first - a phone already
     * plugged never transitions), on the next battery-state event, or after
     * the guard delay when the listener is unavailable (docs.expo.dev/
     * versions/latest/sdk/battery). The subscription is removed in every
     * case: an event, the initial reading, or a guard delay that wins the
     * race (ChargerAwaiter). */
    public async whenCharging(): Promise<void> {
        const charging = ChargerAwaiter.start(SystemDeviceStateReader.isCharging);
        try {
            await Promise.race([
                charging.resolved,
                this.clock.sleep(SystemDeviceStateReader.CHARGING_WAIT_FALLBACK_MS),
            ]);
        } finally {
            charging.dispose();
        }
    }

    /** Resolves on the first thermal level strictly colder than fromStatus,
     * through the native level event or the catch-up reading (the drop may
     * have landed before the subscription - ThermalDropAwaiter). Never
     * resolves when the listener is unavailable or no drop comes: the
     * caller's probe delay decides the wait. Never rejects. */
    public whenCooled(fromStatus: ThermalStatus, signal?: AbortSignal): Promise<void> {
        const wait = ThermalDropAwaiter.start(
            fromStatus,
            this.deviceStatus,
            () => this.readThermalStatus(),
            signal ?? null,
        );

        return wait.dropped;
    }

    private async readThermalStatus(): Promise<ThermalStatus> {
        const reading = await this.deviceStatus.getSnapshot();

        return ThermalStatusMapper.toThermalStatus(reading.level);
    }

    private static isCharging(batteryState: Battery.BatteryState): boolean {
        return batteryState === Battery.BatteryState.CHARGING || batteryState === Battery.BatteryState.FULL;
    }

    /** expo-battery Battery.getBatteryLevelAsync returns the level between 0
     * and 1 and -1 when unknown (docs.expo.dev/versions/latest/sdk/battery);
     * null keeps the unknown reading non-blocking. */
    private static getBatteryLevelOf(rawLevel: number): number | null {
        return rawLevel < 0 ? null : rawLevel;
    }
}

Container.register(
    SystemDeviceStateReader,
    () =>
        new SystemDeviceStateReader(
            Container.get(ActiveRecordingTracker),
            DeviceStatusModule,
            Container.get(SystemClock),
        ),
);
