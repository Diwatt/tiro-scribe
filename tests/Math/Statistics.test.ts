/**
 * Statistics tests: the shared scalar statistics over number arrays. An
 * empty sample answers 0 for every helper, the median averages the two middle
 * values of an even sample and the percentile interpolates linearly between
 * the two nearest ranks.
 */

import { Statistics } from '@/Math';

describe('Statistics', () => {
    it('sums and averages the values', () => {
        expect(Statistics.getSumOf([10, 20, 30])).toBe(60);
        expect(Statistics.getAverageOf([10, 20, 30])).toBe(20);
    });

    it('returns the middle value of an odd sample for the median', () => {
        expect(Statistics.getMedianOf([30, 10, 20])).toBe(20);
    });

    it('averages the two middle values of an even sample for the median', () => {
        expect(Statistics.getMedianOf([10, 20, 30, 40])).toBe(25);
    });

    it('interpolates the percentile between the two nearest ranks', () => {
        const values = [10, 20, 30, 40, 50];

        expect(Statistics.getPercentileOf(values, 5)).toBeCloseTo(12, 6);
        expect(Statistics.getPercentileOf(values, 50)).toBe(30);
        expect(Statistics.getPercentileOf(values, 95)).toBeCloseTo(48, 6);
    });

    it('keeps a single value as every statistic of the sample', () => {
        expect(Statistics.getAverageOf([7])).toBe(7);
        expect(Statistics.getMedianOf([7])).toBe(7);
        expect(Statistics.getPercentileOf([7], 5)).toBe(7);
        expect(Statistics.getPercentileOf([7], 95)).toBe(7);
        expect(Statistics.getStandardDeviationOf([7])).toBe(0);
    });

    it('measures the population standard deviation', () => {
        expect(Statistics.getStandardDeviationOf([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2, 6);
    });

    it('measures the median absolute deviation around the median', () => {
        expect(Statistics.getMadOf([1, 2, 3, 4, 100])).toBe(1);
        expect(Statistics.getMadOf([5, 5, 5, 5])).toBe(0);
        expect(Statistics.getMadOf([])).toBe(0);
    });

    it('measures the interquartile range', () => {
        expect(Statistics.getIqrOf([10, 20, 30, 40, 50])).toBe(20);
        expect(Statistics.getIqrOf([5, 5, 5, 5])).toBe(0);
        expect(Statistics.getIqrOf([])).toBe(0);
    });

    it('weights the average by the given weights', () => {
        expect(Statistics.getWeightedAverageOf([120, 140], [4_000, 3_500])).toBeCloseTo((120 * 4_000 + 140 * 3_500) / 7_500, 6);
    });

    it('falls back to the plain average when the weights sum to zero', () => {
        expect(Statistics.getWeightedAverageOf([10, 20], [0, 0])).toBe(15);
    });

    it('answers zero for a weighted average of an empty sample', () => {
        expect(Statistics.getWeightedAverageOf([], [])).toBe(0);
    });

    it('reads the middle value counted by weight in the weighted median', () => {
        expect(Statistics.getWeightedMedianOf([20, 5], [10, 1_000])).toBe(5);
        expect(Statistics.getWeightedMedianOf([10, 20, 30], [1, 1, 1])).toBe(20);
        expect(Statistics.getWeightedMedianOf([10, 20], [0, 0])).toBe(15);
    });

    it('answers zero for an empty sample instead of a NaN', () => {
        expect(Statistics.getSumOf([])).toBe(0);
        expect(Statistics.getAverageOf([])).toBe(0);
        expect(Statistics.getMedianOf([])).toBe(0);
        expect(Statistics.getPercentileOf([], 50)).toBe(0);
        expect(Statistics.getStandardDeviationOf([])).toBe(0);
    });
});
