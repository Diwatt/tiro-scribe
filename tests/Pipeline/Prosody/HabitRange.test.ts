/**
 * HabitRange tests: the usual band of one measure is the 5th-95th percentile
 * of the comparable encounters' values, with linear interpolation between
 * ranks and the median in the middle. An empty sample reads as a zero band;
 * no NaN or Infinity crosses out.
 */

import { HabitRange } from '@/Pipeline';

describe('HabitRange', () => {
    it('computes the 5th, 50th and 95th percentiles with linear interpolation', () => {
        const range = HabitRange.of([10, 20, 30, 40, 50]);

        expect(range.low).toBeCloseTo(12, 6);
        expect(range.median).toBe(30);
        expect(range.high).toBeCloseTo(48, 6);
    });

    it('averages the two middle values for an even sample', () => {
        const range = HabitRange.of([10, 20, 30, 40]);

        expect(range.median).toBe(25);
        expect(range.low).toBeCloseTo(11.5, 6);
        expect(range.high).toBeCloseTo(38.5, 6);
    });

    it('keeps a single value as the whole band', () => {
        const range = HabitRange.of([7]);

        expect(range.low).toBe(7);
        expect(range.median).toBe(7);
        expect(range.high).toBe(7);
        expect(range.getWidth()).toBe(0);
    });

    it('reads an empty sample as the zero band', () => {
        const range = HabitRange.of([]);

        expect(range.low).toBe(0);
        expect(range.median).toBe(0);
        expect(range.high).toBe(0);
    });

    it('measures the excess above, below and inside the band', () => {
        const range = HabitRange.of([10, 20, 30, 40, 50]);

        expect(range.getExcess(60)).toBeCloseTo(12, 6);
        expect(range.getExcess(0)).toBeCloseTo(-12, 6);
        expect(range.getExcess(30)).toBe(0);
        expect(range.isOutOfRange(30)).toBe(false);
        expect(range.isOutOfRange(60)).toBe(true);
        expect(range.isOutOfRange(0)).toBe(true);
        expect(range.getWidth()).toBeCloseTo(36, 6);
    });
});
