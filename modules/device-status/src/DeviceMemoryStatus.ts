/**
 * Memory status value read by the module: what the process could still
 * allocate, what the device carries in total, and the platform low-RAM
 * classification (reported by Android, estimated from physical memory on
 * iOS).
 */
export class DeviceMemoryStatus {
    private constructor(
        public readonly availableBytes: number,
        public readonly totalBytes: number,
        public readonly isLowRamDevice: boolean,
    ) {}

    public static create(availableBytes: number, totalBytes: number, isLowRamDevice: boolean): DeviceMemoryStatus {
        return new DeviceMemoryStatus(availableBytes, totalBytes, isLowRamDevice);
    }

    public hasAvailableMemoryFor(bytes: number): boolean {
        return this.availableBytes >= bytes;
    }
}
