/**
 * TranscriptChunkDraft - the embeddable content of one future TranscriptChunk:
 * the prefixed embedding text, its speaker, its bounds and the speech-turn
 * range it covers. The context line of a short patient draft never moves the
 * bounds, the turn range or the speaker.
 */
export class TranscriptChunkDraft {
    public constructor(
        public readonly speakerLabel: string,
        public readonly text: string,
        public readonly startMs: number,
        public readonly endMs: number,
        public readonly speechTurnStartIndex: number,
        public readonly speechTurnEndIndex: number,
    ) {}
}
