/**
 * TranscriptChunkPiece - one bounded slice of a SpeechTurn: a long turn is
 * split into near-equal pieces whose times stay proportional to their words.
 */
export class TranscriptChunkPiece {
    public constructor(
        public readonly turnIndex: number,
        public readonly speakerLabel: string,
        public readonly startMs: number,
        public readonly endMs: number,
        public readonly text: string,
        public readonly wordCount: number,
    ) {}
}
