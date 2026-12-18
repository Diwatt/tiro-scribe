/**
 * PitchHistogram tests: 0.5-semitone bins from 50 Hz to 450 Hz, compact
 * merging of the surviving turns, linear interpolation inside the target bin
 * and a null range without any voiced frame.
 */

import { PitchEstimate } from '@/InferenceModel/Pitch';
import { PitchHistogram } from '@/Pipeline';

const countsOf = (...entries: readonly [number, number][]): PitchHistogram => {
    const counts = new Array<number>(PitchHistogram.NB_BINS).fill(0);
    for (const [index, count] of entries) {
        counts[index] = count;
    }

    return new PitchHistogram(counts);
};

describe('PitchHistogram', () => {
    it('bins the voiced frames from 50 Hz to 450 Hz and ignores silence and out-of-range values', () => {
        const histogram = PitchHistogram.ofEstimates([
            new PitchEstimate(50, 1),
            new PitchEstimate(100, 1),
            new PitchEstimate(450, 1),
            new PitchEstimate(0, 0),
            new PitchEstimate(49, 1),
            new PitchEstimate(451, 1),
        ]);

        expect(histogram.counts[0]).toBe(1);
        expect(histogram.counts[24]).toBe(1);
        expect(histogram.counts[76]).toBe(1);
        expect(histogram.getTotalFrames()).toBe(3);
    });

    it('merges the surviving turn histograms and rejects legacy or malformed rows', () => {
        const first = countsOf([0, 2]);
        const second = countsOf([0, 3], [10, 1]);

        const merged = PitchHistogram.mergeHistograms([first.counts, second.counts]);

        expect(merged?.counts[0]).toBe(5);
        expect(merged?.counts[10]).toBe(1);
        expect(PitchHistogram.mergeHistograms([])).toBeNull();
        expect(PitchHistogram.mergeHistograms([null])).toBeNull();
        expect(PitchHistogram.mergeHistograms([new Array<number>(10).fill(1)])).toBeNull();
    });

    it('interpolates linearly inside the target bin', () => {
        const histogram = countsOf([20, 1]);

        expect(histogram.getPercentileSemitonesOf(10)).toBeCloseTo(10.05, 6);
        expect(histogram.getPercentileSemitonesOf(90)).toBeCloseTo(10.45, 6);
        expect(histogram.getRangeSemitones()).toBeCloseTo(0.4, 6);
    });

    it('computes the p10-p90 range over two separated bins', () => {
        const histogram = countsOf([0, 1], [10, 1]);

        expect(histogram.getRangeSemitones()).toBeCloseTo(5.3, 6);
    });

    it('answers no range without any voiced frame', () => {
        expect(countsOf().getRangeSemitones()).toBeNull();
        expect(countsOf().getTotalFrames()).toBe(0);
    });

    it('reads the median hertz from the interpolated middle bin', () => {
        const histogram = countsOf([38, 100]);

        const medianHz = histogram.getMedianHz();

        expect(medianHz).not.toBeNull();
        expect(medianHz as number).toBeGreaterThan(145);
        expect(medianHz as number).toBeLessThan(160);
        expect(countsOf().getMedianHz()).toBeNull();
    });
});
