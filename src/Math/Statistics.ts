/**
 * Statistics - the shared descriptive statistics over plain number arrays: the
 * sum, the average, the median, the linearly interpolated percentile and the
 * population standard deviation. One home every consumer (prosody summaries,
 * habit bands, export aggregates) reads instead of re-implementing the loops.
 * An empty sample answers 0, never a NaN.
 */
export class Statistics {
    public static getAverageOf(values: readonly number[]): number {
        if (values.length === 0) {
            return 0;
        }

        return Statistics.getSumOf(values) / values.length;
    }

    public static getMedianOf(values: readonly number[]): number {
        const sorted = Statistics.getSortedCopyOf(values);
        if (sorted.length === 0) {
            return 0;
        }
        const middle = Math.floor(sorted.length / 2);
        if (sorted.length % 2 === 1) {
            return sorted[middle] as number;
        }

        return ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2;
    }

    public static getPercentileOf(values: readonly number[], percentile: number): number {
        const sorted = Statistics.getSortedCopyOf(values);
        if (sorted.length === 0) {
            return 0;
        }
        if (sorted.length === 1) {
            return sorted[0] as number;
        }
        const rank = (percentile / 100) * (sorted.length - 1);
        const lower = Math.floor(rank);
        const upper = Math.ceil(rank);
        const fraction = rank - lower;
        const lowerValue = sorted[lower] as number;

        return lowerValue + ((sorted[upper] as number) - lowerValue) * fraction;
    }

    public static getStandardDeviationOf(values: readonly number[]): number {
        if (values.length === 0) {
            return 0;
        }
        const average = Statistics.getAverageOf(values);
        let sumOfSquares = 0;
        for (const value of values) {
            const deviation = value - average;
            sumOfSquares += deviation * deviation;
        }

        return Math.sqrt(sumOfSquares / values.length);
    }

    /** The weighted average: total weight 0 falls back to the plain average. */
    public static getWeightedAverageOf(values: readonly number[], weights: readonly number[]): number {
        if (values.length === 0) {
            return 0;
        }
        let weightedSum = 0;
        let totalWeight = 0;
        for (let index = 0; index < values.length; index++) {
            const weight = weights[index] ?? 0;
            weightedSum += (values[index] as number) * weight;
            totalWeight += weight;
        }
        if (totalWeight <= 0) {
            return Statistics.getAverageOf(values);
        }

        return weightedSum / totalWeight;
    }

    public static getSumOf(values: readonly number[]): number {
        let sum = 0;
        for (const value of values) {
            sum += value;
        }

        return sum;
    }

    private static getSortedCopyOf(values: readonly number[]): number[] {
        return [...values].sort((first, second) => first - second);
    }
}
