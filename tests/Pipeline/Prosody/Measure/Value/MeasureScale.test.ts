/**
 * MeasureScale tests: pitch, intensity and articulation curves derive their
 * padded display bounds from their values, with the expected fallbacks.
 */

import { MeasureScale } from '@/Pipeline';

describe('MeasureScale', () => {
    it('frames a pitch curve from zero without going below zero', () => {
        const scale = MeasureScale.fromPitchValues([10, 200], 10);

        expect(scale.min).toBe(0);
        expect(scale.max).toBe(210);
    });

    it('frames an intensity curve on both sides of its padding', () => {
        const scale = MeasureScale.fromIntensityValues([-25, -20], 10);

        expect(scale.min).toBe(-35);
        expect(scale.max).toBe(-10);
    });

    it('frames an empty pitch or intensity curve on the unit scale', () => {
        expect(MeasureScale.fromPitchValues([], 10)).toEqual(new MeasureScale(0, 1));
        expect(MeasureScale.fromIntensityValues([], 10)).toEqual(new MeasureScale(0, 1));
    });

    it('frames an articulation curve from zero with the floor and padding', () => {
        expect(MeasureScale.fromArticulationValues([4.5], 1, 8)).toEqual(new MeasureScale(0, 8));
        expect(MeasureScale.fromArticulationValues([9], 1, 8)).toEqual(new MeasureScale(0, 10));
        expect(MeasureScale.fromArticulationValues([], 1, 8)).toEqual(new MeasureScale(0, 8));
    });
});
