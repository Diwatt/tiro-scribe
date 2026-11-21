/** Transcript and timings of one ASR benchmark run; RTF < 1 means faster than real time. */
export class AsrBenchmarkResult {
    private constructor(
        public readonly transcript: string,
        public readonly audioDurationMs: number,
        public readonly loadMs: number,
        public readonly transcribeMs: number,
        public readonly realTimeFactor: number,
    ) {}

    public static create(
        transcript: string,
        audioDurationMs: number,
        loadMs: number,
        transcribeMs: number,
    ): AsrBenchmarkResult {
        const realTimeFactor = audioDurationMs > 0 ? transcribeMs / audioDurationMs : 0;

        return new AsrBenchmarkResult(transcript, audioDurationMs, loadMs, transcribeMs, realTimeFactor);
    }
}
