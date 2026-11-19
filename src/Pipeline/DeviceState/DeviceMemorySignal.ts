/**
 * DeviceMemorySignal - the phone's memory reading: what the process could
 * still allocate, the device total, the platform low-RAM classification
 * (reported by Android, estimated on iOS). Every field is concrete: a signal
 * always describes a known reading - when the platform could not answer, the
 * reading is absent (DeviceState.memory is null) and an absent reading never
 * blocks a decision, only a known-short one does.
 */
export class DeviceMemorySignal {
    public constructor(
        public readonly availableBytes: number,
        public readonly totalBytes: number,
        public readonly isLowRamDevice: boolean,
    ) {}

    public isKnownToBeBelow(bytes: number): boolean {
        return this.availableBytes < bytes;
    }
}
