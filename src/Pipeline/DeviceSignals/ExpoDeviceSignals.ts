import * as Battery from 'expo-battery';
import { type DeviceStatus, DeviceStatusModule } from 'device-status';
import { Container } from '@/Core/Container';
import { DeviceMemorySignal } from './DeviceMemorySignal';
import { DeviceSignalSnapshot } from './DeviceSignalSnapshot';
import type { DeviceSignals } from './DeviceSignals';
import { RecordingWatch } from './RecordingWatch';
import { ThermalStatusMapper } from './ThermalStatusMapper';

/**
 * ExpoDeviceSignals - the DeviceSignals implementation: thermal level and
 * headroom plus the memory reading from the device-status native module,
 * charging and power saver from expo-battery, the recording state from
 * RecordingWatch. The native side rate-limits the measured headroom (at most
 * one system call per second), so a snapshot per unit stays cheap; a failing
 * memory reading lands as null (unknown - never blocks).
 */
export class ExpoDeviceSignals implements DeviceSignals {
    public constructor(
        private readonly recordingWatch: RecordingWatch,
        // SAFETY: default is the module facade; tests inject a fake
        private readonly deviceStatus: DeviceStatus = DeviceStatusModule,
    ) {}

    public async getSnapshot(): Promise<DeviceSignalSnapshot> {
        const [thermalStatus, memoryStatus, powerState] = await Promise.all([
            this.deviceStatus.getSnapshot(),
            this.deviceStatus.getMemoryStatus().catch(() => null),
            Battery.getPowerStateAsync(),
        ]);

        return DeviceSignalSnapshot.create(
            ThermalStatusMapper.map(thermalStatus.level),
            thermalStatus.headroom,
            this.recordingWatch.isRecordingInProgress(),
            ExpoDeviceSignals.isChargingOf(powerState.batteryState),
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

Container.register(ExpoDeviceSignals, () => new ExpoDeviceSignals(Container.get(RecordingWatch)));
