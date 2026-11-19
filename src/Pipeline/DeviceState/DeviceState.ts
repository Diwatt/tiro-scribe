import type { DeviceMemorySignal } from './DeviceMemorySignal';
import { ThermalStatus } from './ThermalStatus';

/**
 * DeviceState - one reading of the phone signals the budget consumes:
 * thermal status and headroom, the memory reading, charging and power saver,
 * the battery level, the recording state. thermalHeadroom is normalized (0 =
 * cool, 1.0 = the SEVERE threshold) and null where the platform does not
 * expose it; batteryLevel is 0-1 and null where the platform could not answer;
 * memory is null where the module could not answer - unknown readings never
 * block.
 */
export class DeviceState {
    private constructor(
        public readonly thermalStatus: ThermalStatus,
        public readonly thermalHeadroom: number | null,
        public readonly isRecordingInProgress: boolean,
        public readonly isCharging: boolean,
        public readonly isPowerSaverActive: boolean,
        public readonly batteryLevel: number | null,
        public readonly memory: DeviceMemorySignal | null,
    ) {}

    public static create(
        thermalStatus: ThermalStatus,
        thermalHeadroom: number | null,
        isRecordingInProgress: boolean,
        isCharging: boolean,
        isPowerSaverActive: boolean,
        batteryLevel: number | null,
        memory: DeviceMemorySignal | null,
    ): DeviceState {
        return new DeviceState(
            thermalStatus,
            thermalHeadroom,
            isRecordingInProgress,
            isCharging,
            isPowerSaverActive,
            batteryLevel,
            memory,
        );
    }

    public isThermalSevereOrWorse(): boolean {
        return (
            this.thermalStatus === ThermalStatus.Severe ||
            this.thermalStatus === ThermalStatus.Critical ||
            this.thermalStatus === ThermalStatus.Shutdown
        );
    }

    public isThermalLightOrWorse(): boolean {
        return this.thermalStatus !== ThermalStatus.Nominal;
    }

    public hasThermalHeadroomAbove(threshold: number): boolean {
        return this.thermalHeadroom != null && this.thermalHeadroom > threshold;
    }

    /** On battery (not charging) and below the level: an unknown level never
     * triggers the rule. */
    public isOnBatteryBelow(level: number): boolean {
        return !this.isCharging && this.batteryLevel != null && this.batteryLevel < level;
    }
}
