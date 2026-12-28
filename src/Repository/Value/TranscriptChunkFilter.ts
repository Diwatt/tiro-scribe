/**
 * TranscriptChunkFilter - the optional narrowing of a patient chunk lookup:
 * a null field means no restriction on that axis.
 */
export class TranscriptChunkFilter {
    public constructor(
        public readonly speakerLabel: string | null = null,
        public readonly modelName: string | null = null,
    ) {}
}
