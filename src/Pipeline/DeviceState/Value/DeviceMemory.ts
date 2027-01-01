/**
 * DeviceMemory - the phone's memory reading: what the process could still
 * allocate, the device total, the low-RAM classification and the OS
 * memory-pressure flag (the low-memory killer line on Android, jetsam on iOS).
 * A signal only describes a known reading; an absent one never blocks.
 */
export class DeviceMemory {
    public constructor(
        public readonly availableBytes: number,
        public readonly totalBytes: number,
        public readonly isLowRamDevice: boolean,
        public readonly isUnderMemoryPressure: boolean,
    ) {}
}
