/**
 * JointShift tests: a joint shift requires shifted measures from at least two
 * distinct acoustic groups, whatever their direction.
 */

import {
    JointShift,
    MeasureTrend,
    MeasureTrendKind,
    ProsodyMeasure,
    ProsodyMeasureKind,
    ShiftDirection,
    ShiftedMeasure,
} from '@/Pipeline';

describe('JointShift', () => {
    it('returns null when all shifted measures share one group', () => {
        const shifted = [
            new ShiftedMeasure(ProsodyMeasureKind.ArticulationRate, ShiftDirection.Down),
            new ShiftedMeasure(ProsodyMeasureKind.PauseRatio, ShiftDirection.Up),
        ];

        expect(JointShift.fromShiftedMeasures(shifted)).toBeNull();
    });

    it('builds the shift with the count of distinct groups', () => {
        const shifted = [
            new ShiftedMeasure(ProsodyMeasureKind.PitchVariability, ShiftDirection.Down),
            new ShiftedMeasure(ProsodyMeasureKind.ResponseDelay, ShiftDirection.Up),
        ];

        const shift = JointShift.fromShiftedMeasures(shifted);

        expect(shift?.measures).toBe(shifted);
        expect(shift?.nbGroups).toBe(2);
    });

    it('returns null without any shifted measure', () => {
        expect(JointShift.fromShiftedMeasures([])).toBeNull();
    });

    it('builds the shift from persistent measures of two distinct groups', () => {
        const trend = new MeasureTrend(MeasureTrendKind.Above, 2);
        const measures = [
            new ProsodyMeasure(ProsodyMeasureKind.PitchVariability, 1, null, [], trend),
            new ProsodyMeasure(ProsodyMeasureKind.ResponseDelay, 1, null, [], trend),
        ];

        const shift = JointShift.fromMeasures(measures);

        expect(shift?.nbGroups).toBe(2);
        expect(shift?.measures.map((shifted) => shifted.group)).toHaveLength(2);
    });

    it('keeps the shift absent when persistent measures share one group', () => {
        const trend = new MeasureTrend(MeasureTrendKind.Below, 2);
        const measures = [
            new ProsodyMeasure(ProsodyMeasureKind.ArticulationRate, 1, null, [], trend),
            new ProsodyMeasure(ProsodyMeasureKind.PauseRatio, 1, null, [], trend),
        ];

        expect(JointShift.fromMeasures(measures)).toBeNull();
    });
});
