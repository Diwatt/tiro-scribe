/**
 * Memory status value read by the module: what the process could still
 * allocate, what the device carries in total, the platform low-RAM
 * classification (reported by Android, estimated from physical memory on
 * iOS), and the OS memory-pressure flag - whether the device sits close to
 * its low-memory killer line (Android) or jetsam margin (iOS). The pressure
 * flag is the runtime gate the compute budget waits on.
 */
export class DeviceMemoryStatus {
    private constructor(
        public readonly availableBytes: number,
        public readonly totalBytes: number,
        public readonly isLowRamDevice: boolean,
        public readonly isUnderMemoryPressure: boolean,
    ) {}

    public static create(
        availableBytes: number,
        totalBytes: number,
        isLowRamDevice: boolean,
        isUnderMemoryPressure: boolean,
    ): DeviceMemoryStatus {
        return new DeviceMemoryStatus(availableBytes, totalBytes, isLowRamDevice, isUnderMemoryPressure);
    }
}
