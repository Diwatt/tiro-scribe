/**
 * MeasureProvenance - what the measure values were computed with: the DSP and
 * model versions stamped on the rows, the recording's signal-to-noise ratio and
 * the device it was recorded on (empty until the quality row is attached).
 */
export class MeasureProvenance {
    public constructor(
        public readonly dspVersion: string,
        public readonly modelVersion: string,
        public readonly signalToNoiseDb: number | null,
        public readonly deviceModel: string,
    ) {}

    /** The same provenance with the persisted acoustic quality of the recording attached. */
    public withAcousticQuality(signalToNoiseDb: number | null, deviceModel: string): MeasureProvenance {
        return new MeasureProvenance(this.dspVersion, this.modelVersion, signalToNoiseDb, deviceModel);
    }
}
