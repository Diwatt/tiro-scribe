import type { DeviceMemorySignal } from './DeviceMemorySignal';
import { ThermalStatus } from './ThermalStatus';

/**
 * DeviceSignalSnapshot - one reading of the phone signals the budget consumes:
 * thermal status and headroom, the memory reading, charging and power saver,
 * the recording state. thermalHeadroom is normalized (0 = cool, 1.0 = the
 * SEVERE threshold) and null where the platform does not expose it; memory is
 * null where the module could not answer - unknown readings never block.
 */
export class DeviceSignalSnapshot {
    private constructor(
        public readonly thermalStatus: ThermalStatus,
        public readonly thermalHeadroom: number | null,
        public readonly isRecordingInProgress: boolean,
        public readonly isCharging: boolean,
        public readonly isPowerSaverActive: boolean,
        public readonly memory: DeviceMemorySignal | null,
    ) {}

    public static create(
        thermalStatus: ThermalStatus,
        thermalHeadroom: number | null,
        isRecordingInProgress: boolean,
        isCharging: boolean,
        isPowerSaverActive: boolean,
        memory: DeviceMemorySignal | null,
    ): DeviceSignalSnapshot {
        return new DeviceSignalSnapshot(
            thermalStatus,
            thermalHeadroom,
            isRecordingInProgress,
            isCharging,
            isPowerSaverActive,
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
}
