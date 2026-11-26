/**
 * AsrSegmentDecodeReport - the decoding counters of one pipeline ASR segment:
 * what the engine's transcribe report measured (steps, tokens, truncation,
 * loop breaks and their segment time, encode/decode/call wall times) plus the
 * context the run needs to interpret them — the encounter and segment it
 * belongs to, the runtime thread count the native layer reports and the model
 * identity the counters were measured with.
 */
export class AsrSegmentDecodeReport {
    public constructor(
        public readonly encounterUuid: string,
        public readonly segmentIndex: number,
        public readonly nbDecodeSteps: number,
        public readonly nbGeneratedTokens: number,
        public readonly nbSpecialTokens: number,
        public readonly isTruncated: boolean,
        public readonly nbLoopBreaks: number,
        public readonly loopBreakMs: number | null,
        public readonly encodeMs: number,
        public readonly decodeMs: number,
        public readonly wallMs: number,
        public readonly runtimeThreadCount: number | null,
        public readonly modelName: string,
    ) {}
}
