/**
 * Statistics tests: the shared scalar statistics over number arrays. An
 * empty sample answers 0 for every helper, the median averages the two middle
 * values of an even sample and the percentile interpolates linearly between
 * the two nearest ranks.
 */

import { Statistics } from '@/Math';

describe('Statistics', () => {
    it('sums and averages the values', () => {
        expect(Statistics.getSum([10, 20, 30])).toBe(60);
        expect(Statistics.getAverage([10, 20, 30])).toBe(20);
    });

    it('returns the middle value of an odd sample for the median', () => {
        expect(Statistics.getMedian([30, 10, 20])).toBe(20);
    });

    it('averages the two middle values of an even sample for the median', () => {
        expect(Statistics.getMedian([10, 20, 30, 40])).toBe(25);
    });

    it('interpolates the percentile between the two nearest ranks', () => {
        const values = [10, 20, 30, 40, 50];

        expect(Statistics.getPercentile(values, 5)).toBeCloseTo(12, 6);
        expect(Statistics.getPercentile(values, 50)).toBe(30);
        expect(Statistics.getPercentile(values, 95)).toBeCloseTo(48, 6);
    });

    it('keeps a single value as every statistic of the sample', () => {
        expect(Statistics.getAverage([7])).toBe(7);
        expect(Statistics.getMedian([7])).toBe(7);
        expect(Statistics.getPercentile([7], 5)).toBe(7);
        expect(Statistics.getPercentile([7], 95)).toBe(7);
        expect(Statistics.getStandardDeviation([7])).toBe(0);
    });

    it('measures the population standard deviation', () => {
        expect(Statistics.getStandardDeviation([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2, 6);
    });

    it('measures the median absolute deviation around the median', () => {
        expect(Statistics.getMad([1, 2, 3, 4, 100])).toBe(1);
        expect(Statistics.getMad([5, 5, 5, 5])).toBe(0);
        expect(Statistics.getMad([])).toBe(0);
    });

    it('measures the interquartile range', () => {
        expect(Statistics.getIqr([10, 20, 30, 40, 50])).toBe(20);
        expect(Statistics.getIqr([5, 5, 5, 5])).toBe(0);
        expect(Statistics.getIqr([])).toBe(0);
    });

    it('weights the average by the given weights', () => {
        expect(Statistics.getWeightedAverage([120, 140], [4_000, 3_500])).toBeCloseTo((120 * 4_000 + 140 * 3_500) / 7_500, 6);
    });

    it('falls back to the plain average when the weights sum to zero', () => {
        expect(Statistics.getWeightedAverage([10, 20], [0, 0])).toBe(15);
    });

    it('answers zero for a weighted average of an empty sample', () => {
        expect(Statistics.getWeightedAverage([], [])).toBe(0);
    });

    it('reads the middle value counted by weight in the weighted median', () => {
        expect(Statistics.getWeightedMedian([20, 5], [10, 1_000])).toBe(5);
        expect(Statistics.getWeightedMedian([10, 20, 30], [1, 1, 1])).toBe(20);
        expect(Statistics.getWeightedMedian([10, 20], [0, 0])).toBe(15);
    });

    it('answers zero for an empty sample instead of a NaN', () => {
        expect(Statistics.getSum([])).toBe(0);
        expect(Statistics.getAverage([])).toBe(0);
        expect(Statistics.getMedian([])).toBe(0);
        expect(Statistics.getPercentile([], 50)).toBe(0);
        expect(Statistics.getStandardDeviation([])).toBe(0);
    });
});
