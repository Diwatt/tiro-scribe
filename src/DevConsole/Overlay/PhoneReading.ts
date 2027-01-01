import type { DeviceMemory } from '@/Pipeline/DeviceState/Value/DeviceMemory';
import type { DeviceState } from '@/Pipeline/DeviceState/Value/DeviceState';
import { LivePhoneStatus } from './LivePhoneStatus';

/**
 * What is known about the phone at one moment: the live battery and thermal pushes, the power
 * saver, the memory and the recording flag. Memory only refreshes at the throttle's per-job read,
 * hence memoryIsFromLastProcessing; setLive overlays the pushes on the processing-time reading.
 */
export class PhoneReading {
    public live: LivePhoneStatus;

    public constructor(
        live: LivePhoneStatus,
        public isPowerSaverActive: boolean,
        public memory: DeviceMemory | null,
        public memoryIsFromLastProcessing: boolean,
        public isRecordingInProgress: boolean,
    ) {
        this.live = live.clone();
    }

    /** The reading before anything answered: no battery, no thermal, no memory. */
    public static unread(): PhoneReading {
        return new PhoneReading(LivePhoneStatus.unread(), false, null, false, false);
    }

    /** The reading the throttle made at its last per-job read. */
    public static fromDeviceState(deviceState: DeviceState | null): PhoneReading {
        if (deviceState == null) {
            return new PhoneReading(LivePhoneStatus.unread(), false, null, true, false);
        }

        return new PhoneReading(
            new LivePhoneStatus(
                deviceState.batteryLevel,
                deviceState.isCharging,
                deviceState.thermalStatus,
                deviceState.thermalHeadroom,
            ),
            deviceState.isPowerSaverActive,
            deviceState.memory,
            true,
            deviceState.isRecordingInProgress,
        );
    }

    /** The live battery and thermal pushes overlaid on this reading: a null
     * thermal push keeps the current one. */
    public setLive(live: LivePhoneStatus): this {
        this.live = new LivePhoneStatus(
            live.batteryLevel,
            live.isCharging,
            live.thermalStatus ?? this.live.thermalStatus,
            live.thermalHeadroom ?? this.live.thermalHeadroom,
        );

        return this;
    }
}
