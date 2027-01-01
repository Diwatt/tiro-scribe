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
import { PowerReading } from './Value/PowerReading';
import { ThermalReading } from './Value/ThermalReading';
import { ThermalStatus } from './Value/ThermalStatus';

/**
 * SystemDeviceStateReader - the DeviceStateReader implementation: thermal level,
 * headroom and memory from the device-status native module, charging, power saver
 * and battery level from expo-battery, the recording state from
 * ActiveRecordingTracker. Failing readings land as null - they never block.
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
            new ThermalReading(
                thermalReading === null ? ThermalStatus.Unknown : ThermalStatusMapper.toThermalStatus(thermalReading.level),
                thermalReading?.headroom ?? null,
                thermalReading?.isHeadroomMeasured ?? false,
            ),
            new PowerReading(
                powerState !== null && SystemDeviceStateReader.isCharging(powerState.batteryState),
                powerState?.lowPowerMode === true,
                SystemDeviceStateReader.getBatteryLevel(batteryLevel),
            ),
            this.recordingStatus.isRecordingInProgress(),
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

    /** Resolves once the phone is charging, on the next battery-state event, or
     * after the guard delay when the listener is unavailable (ChargerAwaiter). */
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

    /** Resolves on the first thermal level strictly colder than fromStatus, through
     * the level event or the catch-up reading. Never resolves with no drop; never rejects. */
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
    private static getBatteryLevel(rawLevel: number): number | null {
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
