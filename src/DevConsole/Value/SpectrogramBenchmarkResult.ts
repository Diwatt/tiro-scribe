/** Wall-clock cost of one spectrogram computation over a known audio duration. */
export class SpectrogramBenchmarkResult {
    private constructor(
        public readonly label: string,
        public readonly audioDurationMs: number,
        public readonly computeMs: number,
        public readonly realTimeFactor: number,
    ) {}

    public static create(label: string, audioDurationMs: number, computeMs: number): SpectrogramBenchmarkResult {
        return new SpectrogramBenchmarkResult(label, audioDurationMs, computeMs, computeMs / audioDurationMs);
    }
}
