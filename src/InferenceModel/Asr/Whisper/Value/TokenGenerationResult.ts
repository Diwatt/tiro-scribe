/** The plain token outcome of one segment generation: ids, per-token
 * log-probabilities and the decode counters, as produced by TokenGenerator
 * and consumed on the JS thread to build the
 * dated transcript. */
export class TokenGenerationResult {
    public constructor(
        public readonly tokenIds: readonly number[],
        public readonly tokenLogProbs: readonly number[],
        public readonly nbGeneratedTokens: number,
        public readonly nbSpecialTokens: number,
        public readonly nbDecodeSteps: number,
        public readonly isTruncated: boolean,
        public readonly nbLoopBreaks: number,
        public readonly loopBreakMs: number | null,
        public readonly isLoopBroken: boolean,
        public readonly encodeMs: number,
        public readonly decodeMs: number,
    ) {}
}
