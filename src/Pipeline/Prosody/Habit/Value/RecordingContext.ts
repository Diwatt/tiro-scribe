/**
 * RecordingContext - the recording the compared encounter comes from: its
 * signal-to-noise ratio, the device it was recorded on and the device of the
 * patient's habitual history (empty when no history exists yet).
 */
export class RecordingContext {
    public constructor(
        public readonly signalToNoiseDb: number | null,
        public readonly deviceModel: string,
        public readonly habitDeviceModel: string,
    ) {}
}
