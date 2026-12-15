/**
 * ProsodyMeasure tests: every measure kind owns its fixed display scale, the
 * measure computes it from its kind alone, and the comparison with the usual
 * band answers the excess and the out-of-habit flag.
 */

import {
    HabitRange,
    MeasureTrend,
    MeasureTrendKind,
    RecentMark,
    ProsodyMeasure,
    ProsodyMeasureFamily,
    ProsodyMeasureKind,
} from '@/Pipeline';

const measureOf = (kind: ProsodyMeasureKind, value: number, habit: HabitRange | null = null): ProsodyMeasure =>
    new ProsodyMeasure(kind, value, habit, [RecentMark.InRange]);

describe('ProsodyMeasure', () => {
    it('derives the fixed scale of every measure kind', () => {
        expect([measureOf(ProsodyMeasureKind.MedianPitch, 180).scaleMin, measureOf(ProsodyMeasureKind.MedianPitch, 180).scaleMax]).toEqual([60, 400]);
        expect([measureOf(ProsodyMeasureKind.PitchVariability, 3).scaleMin, measureOf(ProsodyMeasureKind.PitchVariability, 3).scaleMax]).toEqual([0, 8]);
        expect([measureOf(ProsodyMeasureKind.PitchRangeSemitones, 12).scaleMin, measureOf(ProsodyMeasureKind.PitchRangeSemitones, 12).scaleMax]).toEqual([0, 24]);
        expect([measureOf(ProsodyMeasureKind.IntensityVariability, 4).scaleMin, measureOf(ProsodyMeasureKind.IntensityVariability, 4).scaleMax]).toEqual([0, 15]);
        expect([measureOf(ProsodyMeasureKind.ArticulationRate, 5).scaleMin, measureOf(ProsodyMeasureKind.ArticulationRate, 5).scaleMax]).toEqual([0, 9]);
        expect([measureOf(ProsodyMeasureKind.PauseRatio, 20).scaleMin, measureOf(ProsodyMeasureKind.PauseRatio, 20).scaleMax]).toEqual([0, 100]);
        expect([measureOf(ProsodyMeasureKind.MedianPauseDuration, 2).scaleMin, measureOf(ProsodyMeasureKind.MedianPauseDuration, 2).scaleMax]).toEqual([0, 5]);
        expect([measureOf(ProsodyMeasureKind.LongPauses, 5).scaleMin, measureOf(ProsodyMeasureKind.LongPauses, 5).scaleMax]).toEqual([0, 10]);
        expect([measureOf(ProsodyMeasureKind.ResponseDelay, 1).scaleMin, measureOf(ProsodyMeasureKind.ResponseDelay, 1).scaleMax]).toEqual([0, 10]);
        expect([measureOf(ProsodyMeasureKind.RelativeIntensity, -5).scaleMin, measureOf(ProsodyMeasureKind.RelativeIntensity, -5).scaleMax]).toEqual([-20, 20]);
        expect([measureOf(ProsodyMeasureKind.TalkTime, 60).scaleMin, measureOf(ProsodyMeasureKind.TalkTime, 60).scaleMax]).toEqual([0, 100]);
        expect([measureOf(ProsodyMeasureKind.TurnLength, 12).scaleMin, measureOf(ProsodyMeasureKind.TurnLength, 12).scaleMax]).toEqual([0, 60]);
    });

    it('gives every kind a non-empty scale', () => {
        for (const kind of Object.values(ProsodyMeasureKind) as ProsodyMeasureKind[]) {
            const measure = measureOf(kind, 0);
            expect(measure.scaleMax).toBeGreaterThan(measure.scaleMin);
        }
    });

    it('answers the excess above, below and inside the habit band', () => {
        const habit = new HabitRange(10, 20, 15, 2.5);

        expect(measureOf(ProsodyMeasureKind.ArticulationRate, 25, habit).getExcess()).toBe(5);
        expect(measureOf(ProsodyMeasureKind.ArticulationRate, 5, habit).getExcess()).toBe(-5);
        expect(measureOf(ProsodyMeasureKind.ArticulationRate, 15, habit).getExcess()).toBe(0);
        expect(measureOf(ProsodyMeasureKind.ArticulationRate, 20, habit).getRobustZScore()).toBe(2);
    });

    it('reads out of habit only with a band and a value outside it', () => {
        const habit = new HabitRange(10, 20, 15, 2.5);

        expect(measureOf(ProsodyMeasureKind.ArticulationRate, 25, habit).isOutOfHabit()).toBe(true);
        expect(measureOf(ProsodyMeasureKind.ArticulationRate, 15, habit).isOutOfHabit()).toBe(false);
        expect(measureOf(ProsodyMeasureKind.ArticulationRate, 25).isOutOfHabit()).toBe(false);
        expect(measureOf(ProsodyMeasureKind.ArticulationRate, 25).getExcess()).toBe(0);
        expect(measureOf(ProsodyMeasureKind.ArticulationRate, 25).getRobustZScore()).toBe(0);
    });

    it('assigns every measure kind to its acoustic family', () => {
        expect(ProsodyMeasure.getFamilyOf(ProsodyMeasureKind.MedianPitch)).toBe(ProsodyMeasureFamily.Pitch);
        expect(ProsodyMeasure.getFamilyOf(ProsodyMeasureKind.PitchVariability)).toBe(ProsodyMeasureFamily.Pitch);
        expect(ProsodyMeasure.getFamilyOf(ProsodyMeasureKind.PitchRangeSemitones)).toBe(ProsodyMeasureFamily.Pitch);
        expect(ProsodyMeasure.getFamilyOf(ProsodyMeasureKind.IntensityVariability)).toBe(ProsodyMeasureFamily.Intensity);
        expect(ProsodyMeasure.getFamilyOf(ProsodyMeasureKind.RelativeIntensity)).toBe(ProsodyMeasureFamily.Intensity);
        expect(ProsodyMeasure.getFamilyOf(ProsodyMeasureKind.ArticulationRate)).toBe(ProsodyMeasureFamily.Temporal);
        expect(ProsodyMeasure.getFamilyOf(ProsodyMeasureKind.PauseRatio)).toBe(ProsodyMeasureFamily.Temporal);
        expect(ProsodyMeasure.getFamilyOf(ProsodyMeasureKind.MedianPauseDuration)).toBe(ProsodyMeasureFamily.Temporal);
        expect(ProsodyMeasure.getFamilyOf(ProsodyMeasureKind.LongPauses)).toBe(ProsodyMeasureFamily.Temporal);
        expect(ProsodyMeasure.getFamilyOf(ProsodyMeasureKind.TurnLength)).toBe(ProsodyMeasureFamily.Temporal);
        expect(ProsodyMeasure.getFamilyOf(ProsodyMeasureKind.TalkTime)).toBe(ProsodyMeasureFamily.Temporal);
        expect(ProsodyMeasure.getFamilyOf(ProsodyMeasureKind.ResponseDelay)).toBe(ProsodyMeasureFamily.Latency);
    });

    it('keeps an optional trend of the measure', () => {
        const trend = new MeasureTrend(MeasureTrendKind.Above, 2);

        expect(new ProsodyMeasure(ProsodyMeasureKind.ArticulationRate, 5, null, [], trend).trend).toBe(trend);
        expect(measureOf(ProsodyMeasureKind.ArticulationRate, 5).trend).toBeNull();
    });
});
