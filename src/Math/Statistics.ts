/**
 * Statistics - shared scalar statistics over number arrays (sum, average,
 * median, percentile, population deviation, MAD and IQR). Empty samples answer
 * 0, never a NaN, and every prosody consumer reads these helpers.
 */
export class Statistics {
    public static getAverage(values: readonly number[]): number {
        if (values.length === 0) {
            return 0;
        }

        return Statistics.getSum(values) / values.length;
    }

    public static getMedian(values: readonly number[]): number {
        const sorted = Statistics.getSortedCopy(values);
        if (sorted.length === 0) {
            return 0;
        }
        const middle = Math.floor(sorted.length / 2);
        if (sorted.length % 2 === 1) {
            return sorted[middle] as number;
        }

        return ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2;
    }

    /** Middle-half spread (75th - 25th percentile): robust fallback when MAD is zero. */
    public static getIqr(values: readonly number[]): number {
        if (values.length === 0) {
            return 0;
        }

        return Statistics.getPercentile(values, 75) - Statistics.getPercentile(values, 25);
    }

    /** Median of absolute deviations from the median: spread that ignores extreme values. */
    public static getMad(values: readonly number[]): number {
        if (values.length === 0) {
            return 0;
        }
        const median = Statistics.getMedian(values);
        const deviations = values.map((value) => Math.abs(value - median));

        return Statistics.getMedian(deviations);
    }

    public static getPercentile(values: readonly number[], percentile: number): number {
        const sorted = Statistics.getSortedCopy(values);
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

    public static getStandardDeviation(values: readonly number[]): number {
        if (values.length === 0) {
            return 0;
        }
        const average = Statistics.getAverage(values);
        let sumOfSquares = 0;
        for (const value of values) {
            const deviation = value - average;
            sumOfSquares += deviation * deviation;
        }

        return Math.sqrt(sumOfSquares / values.length);
    }

    /** Middle value once ranked, each value counting for its weight. */
    public static getWeightedMedian(values: readonly number[], weights: readonly number[]): number {
        const pairs = values.map((value, index) => ({ value, weight: weights[index] ?? 0 })).sort((a, b) => a.value - b.value);
        const totalWeight = pairs.reduce((sum, pair) => sum + pair.weight, 0);
        if (totalWeight <= 0) {
            return Statistics.getMedian(values);
        }
        let cumulative = 0;
        for (const pair of pairs) {
            cumulative += pair.weight;
            if (cumulative >= totalWeight / 2) {
                return pair.value;
            }
        }

        return pairs[pairs.length - 1]?.value ?? 0;
    }

    /** The weighted average: total weight falls back to the plain average. */
    public static getWeightedAverage(values: readonly number[], weights: readonly number[]): number {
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
            return Statistics.getAverage(values);
        }

        return weightedSum / totalWeight;
    }

    public static getSum(values: readonly number[]): number {
        let sum = 0;
        for (const value of values) {
            sum += value;
        }

        return sum;
    }

    private static getSortedCopy(values: readonly number[]): number[] {
        return [...values].sort((first, second) => first - second);
    }
}
