import type { DeviceState } from '../../DeviceState/Value/DeviceState';

/**
 * PostJobDeviceReading - the device signals a tuning event stamps on one job:
 * thermal plateau and headroom, charging, battery level and available RAM, the
 * measures null when the reading carried none.
 */
export class PostJobDeviceReading {
    public constructor(
        public readonly thermalStatus: string | null,
        public readonly headroom: number | null,
        public readonly isThermalHeadroomMeasured: boolean,
        public readonly isCharging: boolean,
        public readonly batteryLevel: number | null,
        public readonly availableRamMb: number | null,
    ) {}

    /** The signals of one job reading, the RAM in megabytes. */
    public static fromDeviceState(deviceState: DeviceState): PostJobDeviceReading {
        return new PostJobDeviceReading(
            deviceState.thermalStatus,
            deviceState.thermalHeadroom,
            deviceState.isThermalHeadroomMeasured,
            deviceState.isCharging,
            deviceState.batteryLevel,
            deviceState.getAvailableRamMb(),
        );
    }
}
