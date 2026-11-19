import * as Battery from 'expo-battery';
import { type DeviceStatus, DeviceStatusModule } from 'device-status';
import { Container } from '@/Core/Container';
import { DeviceMemorySignal } from './DeviceMemorySignal';
import { DeviceState } from './DeviceState';
import type { DeviceStateReader } from './DeviceStateReader';
import { RecordingStatus } from './RecordingStatus';
import { ThermalStatusMapper } from './ThermalStatusMapper';

/**
 * ExpoDeviceStateReader - the DeviceStateReader implementation: thermal level and
 * headroom plus the memory reading from the device-status native module,
 * charging and power saver from expo-battery, the recording state from
 * RecordingStatus. The native side rate-limits the measured headroom (at most
 * one system call per second), so a state per unit stays cheap; a failing
 * memory reading lands as null (unknown - never blocks).
 */
export class ExpoDeviceStateReader implements DeviceStateReader {
    public constructor(
        private readonly recordingStatus: RecordingStatus,
        // SAFETY: default is the module facade; tests inject a fake
        private readonly deviceStatus: DeviceStatus = DeviceStatusModule,
    ) {}

    public async read(): Promise<DeviceState> {
        const [thermalStatus, memoryStatus, powerState] = await Promise.all([
            this.deviceStatus.getSnapshot(),
            this.deviceStatus.getMemoryStatus().catch(() => null),
            Battery.getPowerStateAsync(),
        ]);

        return DeviceState.create(
            ThermalStatusMapper.map(thermalStatus.level),
            thermalStatus.headroom,
            this.recordingStatus.isRecordingInProgress(),
            ExpoDeviceStateReader.isChargingOf(powerState.batteryState),
            powerState.lowPowerMode === true,
            memoryStatus == null
                ? null
                : DeviceMemorySignal.create(memoryStatus.availableBytes, memoryStatus.totalBytes, memoryStatus.isLowRamDevice),
        );
    }

    private static isChargingOf(batteryState: Battery.BatteryState): boolean {
        return batteryState === Battery.BatteryState.CHARGING || batteryState === Battery.BatteryState.FULL;
    }
}

Container.register(ExpoDeviceStateReader, () => new ExpoDeviceStateReader(Container.get(RecordingStatus)));
