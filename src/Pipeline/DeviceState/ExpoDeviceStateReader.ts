import { type DeviceStatus, DeviceStatusModule } from 'device-status';
import * as Battery from 'expo-battery';
import { Container } from '@/Core/Container';
import { DeviceMemorySignal } from './DeviceMemorySignal';
import { DeviceState } from './DeviceState';
import type { DeviceStateReader } from './DeviceStateReader';
import { RecordingStatus } from './RecordingStatus';
import { ThermalStatusMapper } from './ThermalStatusMapper';

/**
 * ExpoDeviceStateReader - the DeviceStateReader implementation: thermal level and
 * headroom plus the memory reading from the device-status native module,
 * charging, power saver and battery level from expo-battery, the recording
 * state from RecordingStatus. The native side rate-limits the measured headroom
 * (at most one system call per second), so a state per unit stays cheap; failing
 * readings land as null (unknown - never blocks). The reading is pulled per
 * unit; expo-battery also ships Battery.addBatteryLevelListener (iOS and
 * Android, docs.expo.dev/versions/latest/sdk/battery) if a cached state ever
 * needs push updates - the per-unit pull makes it unnecessary today.
 */
export class ExpoDeviceStateReader implements DeviceStateReader {
    public constructor(
        private readonly recordingStatus: RecordingStatus,
        // SAFETY: default is the module facade; tests inject a fake
        private readonly deviceStatus: DeviceStatus = DeviceStatusModule,
    ) {}

    public async read(): Promise<DeviceState> {
        const [thermalReading, memoryReading, powerState, batteryLevel] = await Promise.all([
            this.deviceStatus.getSnapshot(),
            this.deviceStatus.getMemoryStatus().catch(() => null),
            Battery.getPowerStateAsync(),
            Battery.getBatteryLevelAsync(),
        ]);

        return DeviceState.create(
            ThermalStatusMapper.map(thermalReading.level),
            thermalReading.headroom,
            this.recordingStatus.isRecordingInProgress(),
            ExpoDeviceStateReader.isChargingOf(powerState.batteryState),
            powerState.lowPowerMode === true,
            ExpoDeviceStateReader.batteryLevelOf(batteryLevel),
            memoryReading == null
                ? null
                : DeviceMemorySignal.create(
                      memoryReading.availableBytes,
                      memoryReading.totalBytes,
                      memoryReading.isLowRamDevice,
                  ),
        );
    }

    private static isChargingOf(batteryState: Battery.BatteryState): boolean {
        return batteryState === Battery.BatteryState.CHARGING || batteryState === Battery.BatteryState.FULL;
    }

    /** expo-battery Battery.getBatteryLevelAsync returns the level between 0
     * and 1 and -1 when unknown (docs.expo.dev/versions/latest/sdk/battery);
     * null keeps the unknown reading non-blocking. */
    private static batteryLevelOf(rawLevel: number): number | null {
        return rawLevel < 0 ? null : rawLevel;
    }
}

Container.register(ExpoDeviceStateReader, () => new ExpoDeviceStateReader(Container.get(RecordingStatus)));
