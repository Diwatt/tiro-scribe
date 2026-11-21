/** Median, p90, mean and max of a list of call durations (ms). */
export class TimingStats {
    private constructor(
        public readonly nbSamples: number,
        public readonly medianMs: number,
        public readonly p90Ms: number,
        public readonly meanMs: number,
        public readonly maxMs: number,
    ) {}

    public static fromDurations(durationsMs: readonly number[]): TimingStats {
        if (durationsMs.length === 0) {
            return new TimingStats(0, 0, 0, 0, 0);
        }

        const sorted = [...durationsMs].sort((left, right) => left - right);
        const meanMs = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;

        return new TimingStats(
            sorted.length,
            TimingStats.getPercentile(sorted, 0.5),
            TimingStats.getPercentile(sorted, 0.9),
            meanMs,
            sorted[sorted.length - 1],
        );
    }

    /** `median/p90 (nbSamples)`, in ms. */
    public getSummary(): string {
        return `${this.medianMs.toFixed(1)}/${this.p90Ms.toFixed(1)} (${this.nbSamples})`;
    }

    /** Nearest-rank percentile over an ascending list. */
    private static getPercentile(sorted: readonly number[], ratio: number): number {
        const rank = Math.max(Math.ceil(ratio * sorted.length), 1);

        return sorted[rank - 1];
    }
}
