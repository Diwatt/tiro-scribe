/**
 * HabitRange tests: the usual band is median +/- k(N) * 1.4826 * MAD, with
 * the calibrated k(N) table from five to ten encounters, the IQR / 1.349
 * fallback when MAD is zero and no band when both spreads are zero.
 */

import { Statistics } from '@/Math';
import { HabitRange, ShiftDirection } from '@/Pipeline';

describe('HabitRange', () => {
    it('uses the calibrated k(5) on a five-encounter window', () => {
        const values = [10, 20, 30, 40, 50];
        const range = HabitRange.of(values);

        expect(range).not.toBeNull();
        expect(range?.median).toBe(30);
        expect(range?.typicalSpread).toBeCloseTo(1.4826 * 10, 6);
        expect(range?.low).toBeCloseTo(30 - 6.7 * 1.4826 * 10, 6);
        expect(range?.high).toBeCloseTo(30 + 6.7 * 1.4826 * 10, 6);
    });

    it('uses the calibrated k(N) across the growing window and k(10) at ten or more', () => {
        for (const N of [5, 6, 7, 8, 9, 10]) {
            const values = Array.from({ length: N }, (_, index) => 10 + index * 2);
            const range = HabitRange.of(values);
            const expectedWidthK =
                N === 10
                    ? HabitRange.MARGIN_MULTIPLIER_BY_SAMPLE_COUNT[10]
                    : HabitRange.MARGIN_MULTIPLIER_BY_SAMPLE_COUNT[N];

            expect(range).not.toBeNull();
            expect(range?.typicalSpread).toBeCloseTo(1.4826 * Statistics.getMadOf(values), 6);
            expect((range?.high ?? 0) - (range?.median ?? 0)).toBeCloseTo(
                (expectedWidthK as number) * 1.4826 * Statistics.getMadOf(values),
                6,
            );
        }
        const wide = Array.from({ length: 12 }, (_, index) => 10 + index * 2);
        const wideRange = HabitRange.of(wide);
        expect((wideRange?.high ?? 0) - (wideRange?.median ?? 0)).toBeCloseTo(
            3.7 * 1.4826 * Statistics.getMadOf(wide),
            6,
        );
    });

    it('arms no band below five samples', () => {
        expect(HabitRange.of([10, 20, 30, 40])).toBeNull();
        expect(HabitRange.of([7])).toBeNull();
        expect(HabitRange.of([])).toBeNull();
    });

    it('falls back to IQR / 1.349 when MAD is zero', () => {
        const range = HabitRange.of([5, 5, 5, 5, 5, 5, 10, 20, 30, 40]);

        expect(range).not.toBeNull();
        expect(range?.typicalSpread).toBeCloseTo(12.5 / 1.349, 6);
        expect(range?.median).toBe(5);
        expect(range?.low).toBeCloseTo(5 - 3.7 * (12.5 / 1.349), 6);
        expect(range?.high).toBeCloseTo(5 + 3.7 * (12.5 / 1.349), 6);
    });

    it('arms no band when both MAD and IQR are zero', () => {
        expect(HabitRange.of([5, 5, 5, 5, 5, 5, 5, 5, 5, 5])).toBeNull();
    });

    it('carries the heavy-tail calibrated multipliers from five to ten samples', () => {
        expect(HabitRange.MARGIN_MULTIPLIER_BY_SAMPLE_COUNT).toEqual({
            5: 6.7,
            6: 5.0,
            7: 4.7,
            8: 4.0,
            9: 3.9,
            10: 3.7,
        });
    });

    it('arms a band on an identical history when a minimum spread floor is given', () => {
        const range = HabitRange.of([0, 0, 0, 0, 0], 0.1);

        expect(range).not.toBeNull();
        expect(range?.typicalSpread).toBe(0.1);
        expect(range?.low).toBeCloseTo(-6.7 * 0.1, 6);
        expect(range?.high).toBeCloseTo(6.7 * 0.1, 6);
        expect(range?.isOutOfRange(0.6)).toBe(false);
        expect(range?.isOutOfRange(0.7)).toBe(true);
    });

    it('keeps the computed spread when it exceeds the floor', () => {
        const range = HabitRange.of([10, 20, 30, 40, 50], 0.1);

        expect(range?.typicalSpread).toBeCloseTo(1.4826 * 10, 6);
    });

    it('exposes the robust z-score against the band scale', () => {
        const range = new HabitRange(10, 20, 15, 2.5);

        expect(range.getRobustZScoreOf(15)).toBe(0);
        expect(range.getRobustZScoreOf(20)).toBe(2);
        expect(range.getRobustZScoreOf(10)).toBe(-2);
        expect(new HabitRange(10, 20, 15, 0).getRobustZScoreOf(25)).toBe(0);
    });

    it('measures the excess above, below and inside the band', () => {
        const range = new HabitRange(10, 20, 15, 2.5);

        expect(range.getExcess(60)).toBe(40);
        expect(range.getExcess(0)).toBe(-10);
        expect(range.getExcess(15)).toBe(0);
        expect(range.isOutOfRange(15)).toBe(false);
        expect(range.isOutOfRange(60)).toBe(true);
        expect(range.isOutOfRange(0)).toBe(true);
        expect(range.getWidth()).toBe(10);
    });

    it('tells the shift direction and whether a value is out on one side', () => {
        const range = new HabitRange(10, 20, 15, 2.5);

        expect(range.getShiftDirectionOf(60)).toBe(ShiftDirection.Up);
        expect(range.getShiftDirectionOf(0)).toBe(ShiftDirection.Down);
        expect(range.getShiftDirectionOf(15)).toBeNull();
        expect(range.isOutOnSide(60, ShiftDirection.Up)).toBe(true);
        expect(range.isOutOnSide(0, ShiftDirection.Up)).toBe(false);
        expect(range.isOutOnSide(0, ShiftDirection.Down)).toBe(true);
    });
});
