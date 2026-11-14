/**
 * AsrTranscribeDiagnostics - measurements of one transcribe call, for the
 * pipeline timings and the WER debugging: program call counts, emitted token
 * count, whether the engine hit its token cap, how often a repetition loop
 * was broken, and the call wall time.
 */
export class AsrTranscribeDiagnostics {
    public constructor(
        public readonly nbEncode: number,
        public readonly nbDecodeSteps: number,
        public readonly nbGeneratedTokens: number,
        public readonly isTruncated: boolean,
        public readonly nbLoopBreaks: number,
        public readonly wallMs: number,
    ) {}
}
