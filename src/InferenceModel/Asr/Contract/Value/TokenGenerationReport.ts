/**
 * TokenGenerationReport - what one token generation pass produced and how it
 * stopped: emitted and special token counts, decode steps, truncation and the
 * loop-break outcome.
 */
export class TokenGenerationReport {
    public constructor(
        public readonly nbGeneratedTokens: number,
        public readonly nbSpecialTokens: number,
        public readonly nbDecodeSteps: number,
        public readonly isTruncated: boolean,
        public readonly nbLoopBreaks: number,
        public readonly loopBreakMs: number | null,
    ) {}
}
