import type { DeviceMemory } from './DeviceMemory';
import { ThermalStatus } from './ThermalStatus';

/**
 * DeviceState - one reading of the phone signals the throttle consumes:
 * thermal status and headroom, the memory reading, charging and power saver,
 * the battery level, the recording state. thermalHeadroom is normalized (0 =
 * cool, 1.0 = the SEVERE threshold); isThermalHeadroomMeasured tells a
 * measured value (Android API 31+) from a level-derived estimate (iOS, or an
 * Android estimator that answered NaN) - thermal rules only trust the
 * measured one. batteryLevel is 0-1 and null where the platform could not
 * answer; memory is null where the module could not answer - unknown readings
 * never block.
 */
export class DeviceState {
    public constructor(
        public readonly thermalStatus: ThermalStatus,
        public readonly thermalHeadroom: number | null,
        public readonly isThermalHeadroomMeasured: boolean,
        public readonly isRecordingInProgress: boolean,
        public readonly isCharging: boolean,
        public readonly isPowerSaverActive: boolean,
        public readonly batteryLevel: number | null,
        public readonly memory: DeviceMemory | null,
    ) {}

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

    /** The same reading with one simulated signal: the bench overrides a value,
     * everything else stays measured. */
    public withBatteryLevel(batteryLevel: number | null): DeviceState {
        return this.copyWith(this.thermalStatus, this.isCharging, batteryLevel);
    }

    public withCharging(isCharging: boolean): DeviceState {
        return this.copyWith(this.thermalStatus, isCharging, this.batteryLevel);
    }

    public withThermalStatus(thermalStatus: ThermalStatus): DeviceState {
        return this.copyWith(thermalStatus, this.isCharging, this.batteryLevel);
    }

    private copyWith(
        thermalStatus: ThermalStatus,
        isCharging: boolean,
        batteryLevel: number | null,
    ): DeviceState {
        return new DeviceState(
            thermalStatus,
            this.thermalHeadroom,
            this.isThermalHeadroomMeasured,
            this.isRecordingInProgress,
            isCharging,
            this.isPowerSaverActive,
            batteryLevel,
            this.memory,
        );
    }
}
