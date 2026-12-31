import type { DeviceMemory } from '@/Pipeline/DeviceState/Value/DeviceMemory';
import type { DeviceState } from '@/Pipeline/DeviceState/Value/DeviceState';
import type { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import type { LivePhoneStatus } from './LivePhoneStatus';

/**
 * PhoneReading - what is known about the phone at one moment: the battery and
 * thermal readings, the power saver, the memory and the recording flag. The
 * memory only refreshes at the throttle's per-job read, hence the
 * memoryIsFromLastProcessing marker; the live battery and thermal pushes overlay
 * the processing-time readings through setLive.
 */
export class PhoneReading {
    public constructor(
        public batteryLevel: number | null,
        public isCharging: boolean,
        public thermalStatus: ThermalStatus | null,
        public thermalHeadroom: number | null,
        public isPowerSaverActive: boolean,
        public memory: DeviceMemory | null,
        public memoryIsFromLastProcessing: boolean,
        public isRecordingInProgress: boolean,
    ) {}

    /** The reading before anything answered: no battery, no thermal, no memory. */
    public static unread(): PhoneReading {
        return new PhoneReading(null, false, null, null, false, null, false, false);
    }

    /** The reading the throttle made at its last per-job read. */
    public static fromDeviceState(deviceState: DeviceState | null): PhoneReading {
        if (deviceState == null) {
            return new PhoneReading(null, false, null, null, false, null, true, false);
        }

        return new PhoneReading(
            deviceState.batteryLevel,
            deviceState.isCharging,
            deviceState.thermalStatus,
            deviceState.thermalHeadroom,
            deviceState.isPowerSaverActive,
            deviceState.memory,
            true,
            deviceState.isRecordingInProgress,
        );
    }

    /** The live battery and thermal pushes overlaid on this reading: a null
     * thermal push keeps the current one. */
    public setLive(live: LivePhoneStatus): this {
        this.batteryLevel = live.batteryLevel;
        this.isCharging = live.isCharging;
        this.thermalStatus = live.thermalStatus ?? this.thermalStatus;
        this.thermalHeadroom = live.thermalHeadroom ?? this.thermalHeadroom;

        return this;
    }
}
