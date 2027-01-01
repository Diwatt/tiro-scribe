/**
 * Memory status read by the module: allocatable bytes, device total, the platform low-RAM
 * classification, and the OS memory-pressure flag the compute budget waits on as its runtime gate.
 */
export class DeviceMemoryStatus {
    public constructor(
        public readonly availableBytes: number,
        public readonly totalBytes: number,
        public readonly isLowRamDevice: boolean,
        public readonly isUnderMemoryPressure: boolean,
    ) {}
}
