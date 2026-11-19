/**
 * DeviceMemorySignal - the pipeline's memory reading: what the process could
 * still allocate, the device total, the platform low-RAM classification
 * (reported by Android, estimated on iOS). null = unknown reading (the
 * platform could not answer): an unknown reading never blocks a decision,
 * only a known-short one does.
 */
export class DeviceMemorySignal {
    private constructor(
        public readonly availableBytes: number | null,
        public readonly totalBytes: number | null,
        public readonly isLowRamDevice: boolean | null,
    ) {}

    public static create(
        availableBytes: number | null,
        totalBytes: number | null,
        isLowRamDevice: boolean | null,
    ): DeviceMemorySignal {
        return new DeviceMemorySignal(availableBytes, totalBytes, isLowRamDevice);
    }

    public isKnownToBeBelow(bytes: number): boolean {
        return this.availableBytes != null && this.availableBytes < bytes;
    }
}
