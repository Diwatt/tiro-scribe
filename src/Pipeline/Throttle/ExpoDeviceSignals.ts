import * as Battery from 'expo-battery';
import { DeviceThermalStatus, DeviceThermalStatusModule, type ThermalStatusLevel } from 'thermal-status';
import { Container } from '@/Core/Container';
import { RecordingWatch } from './RecordingWatch';
import { DeviceSignalSnapshot } from './DeviceSignalSnapshot';
import type { DeviceSignals } from './DeviceSignals';
import { ThermalStatusMapper } from './ThermalStatusMapper';

/**
 * ExpoDeviceSignals - the DeviceSignals implementation: thermal level and
 * headroom from the thermal-status native module, charging and power saver
 * from expo-battery, the recording state from RecordingWatch. The native side
 * rate-limits the measured headroom (at most one system call per second), so
 * a snapshot per scheduler unit stays cheap.
 */
export class ExpoDeviceSignals implements DeviceSignals {
    public constructor(
        private readonly recordingWatch: RecordingWatch,
        // SAFETY: default is the module facade; tests inject a fake
        private readonly thermalStatus: DeviceThermalStatus = DeviceThermalStatusModule,
    ) {}

    public async getSnapshot(): Promise<DeviceSignalSnapshot> {
        const [thermalStatus, powerState] = await Promise.all([
            this.thermalStatus.getSnapshot(),
            Battery.getPowerStateAsync(),
        ]);

        return DeviceSignalSnapshot.create(
            ThermalStatusMapper.map(thermalStatus.level),
            thermalStatus.headroom,
            this.recordingWatch.isRecordingInProgress(),
            ExpoDeviceSignals.isChargingOf(powerState.batteryState),
            powerState.lowPowerMode === true,
        );
    }

    private static isChargingOf(batteryState: Battery.BatteryState): boolean {
        return batteryState === Battery.BatteryState.CHARGING || batteryState === Battery.BatteryState.FULL;
    }
}

Container.register(ExpoDeviceSignals, () => new ExpoDeviceSignals(Container.get(RecordingWatch)));
