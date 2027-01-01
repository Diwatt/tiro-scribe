/**
 * TranscriptionCoverage - what the persisted transcription already covers of
 * one encounter: its speech turns and the summary blocks planned from them.
 * Both read zero while the transcription does not exist.
 */
export class TranscriptionCoverage {
    public constructor(
        public readonly nbSpeechTurns: number,
        public readonly nbSummaryBlocks: number,
    ) {}
}
