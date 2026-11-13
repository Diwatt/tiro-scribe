/**
 * TimingStats – Descriptive statistics over a set of per-call durations
 * (milliseconds): median, p90, mean and max. Built from a readonly number list
 * so the runner only accumulates raw samples.
 */
export class TimingStats {
    private constructor(
        public readonly nbSamples: number,
        public readonly medianMs: number,
        public readonly p90Ms: number,
        public readonly meanMs: number,
        public readonly maxMs: number,
    ) {}

    public static create(durations: readonly number[]): TimingStats {
        if (durations.length === 0) {
            return new TimingStats(0, 0, 0, 0, 0);
        }

        const sorted = [...durations].sort((left, right) => left - right);
        const median = TimingStats.percentile(sorted, 0.5);
        const p90 = TimingStats.percentile(sorted, 0.9);
        const mean = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;

        return new TimingStats(sorted.length, median, p90, mean, sorted[sorted.length - 1]);
    }

    private static percentile(sorted: readonly number[], ratio: number): number {
        const rank = Math.max(Math.ceil(ratio * sorted.length), 1);

        return sorted[rank - 1];
    }
}
