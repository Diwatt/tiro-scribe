/**
 * DeviceMemory - the phone's memory reading: what the process could still
 * allocate, the device total, the platform low-RAM classification (reported
 * by Android, estimated on iOS) and the OS memory-pressure flag - whether the
 * device sits close to its low-memory killer line (Android) or jetsam margin
 * (iOS). Every field is concrete: a signal always describes a known reading -
 * when the platform could not answer, the reading is absent (DeviceState
 * .memory is null) and an absent reading never blocks a decision, only a
 * known-pressured one does.
 */
export class DeviceMemory {
    public constructor(
        public readonly availableBytes: number,
        public readonly totalBytes: number,
        public readonly isLowRamDevice: boolean,
        public readonly isUnderMemoryPressure: boolean,
    ) {}
}
