/**
 * MeasureHabitComparator tests: one measure is placed in its habit band when
 * the status arms it, with the last five recent marks and the same-side
 * persistence trend.
 */

import {
    EncounterProsodyMeasurement,
    EncounterTimeline,
    HabitStatus,
    MeasureHabitComparator,
    MeasureProvenance,
    MeasureTrendKind,
    ProsodyAggregate,
    ProsodyMeasureKind,
    ProsodyTrack,
    ProsodyTrackSet,
    RecentMark,
    TurnCoverage,
} from '@/Pipeline';

const factsOf = (...values: readonly (readonly [ProsodyMeasureKind, number])[]): EncounterProsodyMeasurement => {
    const track = new ProsodyTrack([], 0, 1);

    return new EncounterProsodyMeasurement(
        new ProsodyAggregate(new Map(values), null),
        [],
        new EncounterTimeline(0, 0),
        new TurnCoverage(0, 0, 0, false),
        new MeasureProvenance('', '', null, ''),
        new ProsodyTrackSet(track, track, track),
        null,
    );
};


describe('MeasureHabitComparator', () => {
    const comparator = (): MeasureHabitComparator => new MeasureHabitComparator();

    it('places the value in its habit band when the status arms it', () => {
        const previous = [10, 20, 30, 40, 50].map((value) =>
            factsOf([ProsodyMeasureKind.MedianPitch, value]),
        );
        const status = new HabitStatus(5, 10, true);

        const measure = comparator().compare(ProsodyMeasureKind.MedianPitch, 30, previous, status);

        expect(measure.habit?.median).toBe(30);
    });

    it('leaves the habit absent until the status arms it', () => {
        const previous = [10, 20, 30, 40].map((value) =>
            factsOf([ProsodyMeasureKind.MedianPitch, value]),
        );
        const status = new HabitStatus(4, 10, true);

        const measure = comparator().compare(ProsodyMeasureKind.MedianPitch, 30, previous, status);

        expect(measure.habit).toBeNull();
    });

    it('marks the last five encounters out of range or in range, with missing leading slots', () => {
        const previous = [
            factsOf([ProsodyMeasureKind.MedianPitch, 10]),
            factsOf([ProsodyMeasureKind.MedianPitch, 20]),
        ];
        const status = new HabitStatus(5, 10, false);

        const measure = comparator().compare(ProsodyMeasureKind.MedianPitch, 20, previous, status);

        expect(measure.recent).toEqual([
            RecentMark.Missing,
            RecentMark.Missing,
            RecentMark.Missing,
            RecentMark.InRange,
            RecentMark.InRange,
        ]);
    });

    it('marks a previous value beyond the habit as out of range', () => {
        const previous = [10, 20, 30, 40, 50, 200].map((value) =>
            factsOf([ProsodyMeasureKind.MedianPitch, value]),
        );
        const status = new HabitStatus(6, 10, true);

        const measure = comparator().compare(ProsodyMeasureKind.MedianPitch, 30, previous, status);

        expect(measure.recent).toEqual([
            RecentMark.InRange,
            RecentMark.InRange,
            RecentMark.InRange,
            RecentMark.InRange,
            RecentMark.OutOfRange,
        ]);
    });

    it('marks an encounter without the measure as missing', () => {
        const previous = [
            factsOf([ProsodyMeasureKind.MedianPitch, 10]),
            factsOf([ProsodyMeasureKind.MedianPitch, 20]),
            factsOf([ProsodyMeasureKind.MedianPitch, 20]),
            factsOf([ProsodyMeasureKind.MedianPitch, 20]),
            factsOf(),
        ];
        const status = new HabitStatus(5, 10, false);

        const measure = comparator().compare(ProsodyMeasureKind.MedianPitch, 20, previous, status);

        expect(measure.recent).toEqual([
            RecentMark.InRange,
            RecentMark.InRange,
            RecentMark.InRange,
            RecentMark.InRange,
            RecentMark.Missing,
        ]);
    });

    it('reports a persistent trend when the previous encounter is out on the same side', () => {
        const previous = [10, 20, 30, 40, 50, 60, 70, 80, 80, 200].map((value) =>
            factsOf([ProsodyMeasureKind.MedianPitch, value]),
        );
        const status = new HabitStatus(10, 10, true);

        const persistent = comparator().compare(ProsodyMeasureKind.MedianPitch, 200, previous, status);
        const isolated = comparator().compare(ProsodyMeasureKind.MedianPitch, 20, previous, status);

        expect(persistent.habit).not.toBeNull();
        expect(persistent.trend?.kind).toBe(MeasureTrendKind.Above);
        expect(persistent.trend?.nbEncounters).toBe(2);
        expect(isolated.trend).toBeNull();
    });

    it('uses the habit only for the trend and never when its width is unusable', () => {
        const previous = [factsOf([ProsodyMeasureKind.MedianPitch, 10])];
        const status = new HabitStatus(5, 10, true);
        const measure = comparator().compare(ProsodyMeasureKind.MedianPitch, 60, previous, status);

        expect(measure.habit).toBeNull();
        expect(measure.trend).toBeNull();
    });


});
