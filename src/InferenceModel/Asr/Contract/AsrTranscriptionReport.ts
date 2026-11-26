/**
 * AsrTranscriptionReport - measurements of one transcribe call, for the pipeline
 * timings and the WER debugging: program call counts, emitted token count and
 * how many were Whisper special tokens, whether the engine stopped without a
 * clean end (memory cap or broken loop), the loop breaks and where the last
 * one was cut (segment time of the last emitted timestamp, null when none was
 * emitted), the encode/decode wall time split and the call wall time.
 */
export class AsrTranscriptionReport {
    public constructor(
        public readonly nbEncodes: number,
        public readonly nbDecodeSteps: number,
        public readonly nbGeneratedTokens: number,
        public readonly nbSpecialTokens: number,
        public readonly isTruncated: boolean,
        public readonly nbLoopBreaks: number,
        public readonly loopBreakMs: number | null,
        public readonly encodeMs: number,
        public readonly decodeMs: number,
        public readonly wallMs: number,
    ) {}
}
