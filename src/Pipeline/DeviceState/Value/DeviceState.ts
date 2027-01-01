import type { DeviceMemory } from './DeviceMemory';
import { PowerReading } from './PowerReading';
import { ThermalReading } from './ThermalReading';
import { ThermalStatus } from './ThermalStatus';

/**
 * DeviceState - one reading of the phone signals the throttle consumes: the
 * thermal reading, the power reading, the memory and the recording state.
 * Unknown readings are null and never block.
 */
export class DeviceState {
    /** Measured headroom past this normalized level engages strain (downgrade).
     * Pixel 10a at nominal thermal cruises at 0.64 and peaks at 0.74: 0.8 keeps a 0.20 margin to SEVERE (1.0). */
    public static readonly HEADROOM_DOWNGRADE_THRESHOLD = 0.8;
    /** Measured headroom at or under this normalized level releases strain
     * (0.1 hysteresis below the downgrade threshold). */
    public static readonly HEADROOM_RELEASE_THRESHOLD = 0.7;

    /** The thermal plateaus at or past severe. */
    private static readonly SEVERE_THERMAL_STATUSES: readonly ThermalStatus[] = [
        ThermalStatus.Severe,
        ThermalStatus.Critical,
        ThermalStatus.Shutdown,
    ];

    public readonly batteryLevel: number | null;
    public readonly isCharging: boolean;
    public readonly isPowerSaverActive: boolean;
    public readonly isRecordingInProgress: boolean;
    public readonly isThermalHeadroomMeasured: boolean;
    public readonly memory: DeviceMemory | null;
    public readonly thermalHeadroom: number | null;
    public readonly thermalStatus: ThermalStatus;

    private readonly powerReading: PowerReading;
    private readonly thermalReading: ThermalReading;

    public constructor(
        thermalReading: ThermalReading,
        powerReading: PowerReading,
        isRecordingInProgress: boolean,
        memory: DeviceMemory | null,
    ) {
        this.thermalReading = thermalReading;
        this.powerReading = powerReading;
        this.isRecordingInProgress = isRecordingInProgress;
        this.memory = memory;
        this.thermalStatus = thermalReading.thermalStatus;
        this.thermalHeadroom = thermalReading.thermalHeadroom;
        this.isThermalHeadroomMeasured = thermalReading.isThermalHeadroomMeasured;
        this.isCharging = powerReading.isCharging;
        this.isPowerSaverActive = powerReading.isPowerSaverActive;
        this.batteryLevel = powerReading.batteryLevel;
    }

    /** The available RAM in megabytes, rounded: null where the platform
     * could not answer. */
    public getAvailableRamMb(): number | null {
        if (this.memory === null) {
            return null;
        }

        return Math.round(this.memory.availableBytes / 1_000_000);
    }

    /** The reading where every signal is unknown: a failed read answers this
     * instead of breaking the close-out. */
    public static unknown(): DeviceState {
        return new DeviceState(ThermalReading.unknown(), PowerReading.unknown(), false, null);
    }

    public isThermalSevereOrWorse(): boolean {
        return DeviceState.SEVERE_THERMAL_STATUSES.includes(this.thermalStatus);
    }

    public isThermalLightOrWorse(): boolean {
        return this.thermalStatus !== ThermalStatus.Nominal && this.thermalStatus !== ThermalStatus.Unknown;
    }

    public hasThermalHeadroomAbove(threshold: number): boolean {
        return this.thermalHeadroom != null && this.thermalHeadroom > threshold;
    }

    /** Nominal, no power saver, and - when the headroom is measured - under
     * the strain release threshold: nothing to cool, nothing to bound. */
    public isCold(): boolean {
        if (this.thermalStatus !== ThermalStatus.Nominal) {
            return false;
        }
        if (this.isPowerSaverActive) {
            return false;
        }
        if (!this.isThermalHeadroomMeasured) {
            return true;
        }

        return (this.thermalHeadroom ?? 0) <= DeviceState.HEADROOM_RELEASE_THRESHOLD;
    }

    /** On battery (not charging) and below the level: an unknown level never
     * triggers the rule. */
    public isOnBatteryBelow(level: number): boolean {
        return !this.isCharging && this.batteryLevel != null && this.batteryLevel < level;
    }

    /** The same reading with one simulated signal: the bench overrides a value,
     * everything else stays measured. */
    public withBatteryLevel(batteryLevel: number | null): DeviceState {
        return this.cloneWith(this.thermalReading, this.powerReading.withBatteryLevel(batteryLevel));
    }

    public withCharging(isCharging: boolean): DeviceState {
        return this.cloneWith(this.thermalReading, this.powerReading.withCharging(isCharging));
    }

    public withThermalStatus(thermalStatus: ThermalStatus): DeviceState {
        return this.cloneWith(this.thermalReading.withThermalStatus(thermalStatus), this.powerReading);
    }

    private cloneWith(thermalReading: ThermalReading, powerReading: PowerReading): DeviceState {
        return new DeviceState(thermalReading, powerReading, this.isRecordingInProgress, this.memory);
    }
}
