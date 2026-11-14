import { RecentMark } from '@/Components/Kit/RecentMark';
import { EncounterVoice } from '@/Screen/Display/EncounterVoice';
import { HabitRange } from '@/Screen/Display/HabitRange';
import { HabitStatus } from '@/Screen/Display/HabitStatus';
import { JointShift } from '@/Screen/Display/JointShift';
import { MeasureTrend, MeasureTrendKind } from '@/Screen/Display/MeasureTrend';
import { RejectedMeasure, RejectedMeasureKind } from '@/Screen/Display/RejectedMeasure';
import { ShiftDirection, ShiftedMeasure } from '@/Screen/Display/ShiftedMeasure';
import { VoiceMeasure, VoiceMeasureGroup, VoiceMeasureKind } from '@/Screen/Display/VoiceMeasure';
import { VoiceTrack } from '@/Screen/Display/VoiceTrack';

const RECENT = [RecentMark.InRange];
const measure = (value: number, habit: HabitRange | null = HabitRange.create(10, 20, 15), trend: MeasureTrend | null = null) =>
    VoiceMeasure.create(VoiceMeasureKind.Pace, value, 0, 40, habit, RECENT, trend);

describe('HabitRange', () => {
    const range = HabitRange.create(10, 20, 15);

    it('measures its width', () => {
        expect(range.getWidth()).toBe(10);
    });

    it('returns a positive excess above the range', () => {
        expect(range.getExcess(26)).toBe(6);
    });

    it('returns a negative excess below the range', () => {
        expect(range.getExcess(7)).toBe(-3);
    });

    it('returns no excess inside the range', () => {
        expect(range.getExcess(12)).toBe(0);
    });
});

describe('MeasureTrend', () => {
    it('is persistent from two encounters', () => {
        expect(MeasureTrend.create(MeasureTrendKind.Above, 2).isPersistent()).toBe(true);
    });

    it('is not persistent over a single encounter', () => {
        expect(MeasureTrend.create(MeasureTrendKind.Rising, 1).isPersistent()).toBe(false);
    });
});

describe('HabitStatus', () => {
    it('counts the encounters still missing', () => {
        const status = HabitStatus.create(3, 21, true);
        expect(status.getNbMissing()).toBe(2);
        expect(status.hasHabit()).toBe(false);
    });

    it('has a habit from the required number of encounters', () => {
        const status = HabitStatus.create(8, 24, false);
        expect(status.getNbMissing()).toBe(0);
        expect(status.hasHabit()).toBe(true);
    });
});

describe('VoiceMeasure', () => {
    it('has no deviation without a habit', () => {
        expect(measure(30, null).getDeviationLevel()).toBe(0);
    });

    it('has no deviation when the habit has no width', () => {
        expect(measure(30, HabitRange.create(10, 10, 10)).getDeviationLevel()).toBe(0);
    });

    it('has no deviation inside the range', () => {
        expect(measure(15).getDeviationLevel()).toBe(0);
    });

    it('grades a small deviation as level 1', () => {
        expect(measure(23).getDeviationLevel()).toBe(1);
    });

    it('grades a medium deviation as level 2', () => {
        expect(measure(27).getDeviationLevel()).toBe(2);
    });

    it('grades a deviation of one range width or more as level 3', () => {
        expect(measure(31).getDeviationLevel()).toBe(3);
    });

    it('has no excess without a habit', () => {
        expect(measure(30, null).getExcess()).toBe(0);
        expect(measure(30, null).isOutOfHabit()).toBe(false);
    });

    it('is out of habit when the value leaves the range', () => {
        expect(measure(25).getExcess()).toBe(5);
        expect(measure(25).isOutOfHabit()).toBe(true);
    });

    it.each([
        [VoiceMeasureKind.MedianPitch, VoiceMeasureGroup.Pitch],
        [VoiceMeasureKind.PitchVariability, VoiceMeasureGroup.Pitch],
        [VoiceMeasureKind.Pace, VoiceMeasureGroup.Rhythm],
        [VoiceMeasureKind.LongPauses, VoiceMeasureGroup.Rhythm],
        [VoiceMeasureKind.ResponseDelay, VoiceMeasureGroup.Rhythm],
        [VoiceMeasureKind.TalkTime, VoiceMeasureGroup.Exchange],
        [VoiceMeasureKind.TurnLength, VoiceMeasureGroup.Exchange],
        [VoiceMeasureKind.Overlaps, VoiceMeasureGroup.Exchange],
        [VoiceMeasureKind.IntensityVariability, VoiceMeasureGroup.Intensity],
    ])('files %s under %s', (kind, group) => {
        expect(VoiceMeasure.create(kind, 1, 0, 2, null, RECENT).getGroup()).toBe(group);
    });

    it('places a value on its scale', () => {
        expect(measure(10).getPosition(10)).toBe(0.25);
    });

    it('clamps positions to the scale', () => {
        expect(measure(10).getPosition(-5)).toBe(0);
        expect(measure(10).getPosition(90)).toBe(1);
    });

    it('returns position 0 on an empty scale', () => {
        expect(VoiceMeasure.create(VoiceMeasureKind.Pace, 1, 5, 5, null, RECENT).getPosition(5)).toBe(0);
    });

    it('shows one decimal for fine-grained measures', () => {
        expect(VoiceMeasure.create(VoiceMeasureKind.ResponseDelay, 1.4, 0, 4, null, RECENT).getFractionDigits()).toBe(1);
    });

    it('shows whole numbers for counted measures', () => {
        expect(measure(10).getFractionDigits()).toBe(0);
    });
});

describe('ShiftedMeasure and JointShift', () => {
    it('keep the measures shifting together', () => {
        const shifted = ShiftedMeasure.create(VoiceMeasureKind.MedianPitch, ShiftDirection.Up);
        const shift = JointShift.create([shifted], 2);
        expect(shift.measures[0].direction).toBe(ShiftDirection.Up);
        expect(shift.nbEncounters).toBe(2);
    });
});

describe('RejectedMeasure', () => {
    it('defaults to no duration and no time', () => {
        const rejected = RejectedMeasure.create(RejectedMeasureKind.Pace, 410);
        expect(rejected.durationMs).toBe(0);
        expect(rejected.time).toBe('');
    });
});

describe('VoiceTrack', () => {
    it('has a median of 0 when empty', () => {
        expect(VoiceTrack.create([], 0, 1).getMedian()).toBe(0);
    });

    it('takes the middle value of an odd series', () => {
        expect(VoiceTrack.create([3, 1, 2], 0, 5).getMedian()).toBe(2);
    });

    it('averages the two middle values of an even series', () => {
        expect(VoiceTrack.create([4, 1, 3, 2], 0, 5).getMedian()).toBe(2.5);
    });

    it('has a band when lows and highs match the values', () => {
        expect(VoiceTrack.create([1, 2], 0, 5, [0, 1], [2, 3]).hasBand()).toBe(true);
    });

    it('has no band by default', () => {
        expect(VoiceTrack.create([1, 2], 0, 5).hasBand()).toBe(false);
    });
});

describe('EncounterVoice', () => {
    const track = VoiceTrack.create([1], 0, 2);
    const persistent = measure(30, HabitRange.create(10, 20, 15), MeasureTrend.create(MeasureTrendKind.Above, 3));
    const oneOff = VoiceMeasure.create(
        VoiceMeasureKind.MedianPitch,
        30,
        0,
        40,
        HabitRange.create(10, 20, 15),
        RECENT,
        MeasureTrend.create(MeasureTrendKind.Above, 1),
    );
    const inside = VoiceMeasure.create(VoiceMeasureKind.TalkTime, 15, 0, 40, HabitRange.create(10, 20, 15), RECENT);
    const voice = EncounterVoice.create(HabitStatus.create(8, 24, true), [persistent, oneOff, inside], null, [], track, track, track, 52);

    it('lists the measures of a group', () => {
        expect(voice.getMeasuresOf(VoiceMeasureGroup.Rhythm)).toEqual([persistent]);
    });

    it('counts measures out of habit', () => {
        expect(voice.getNbOutOfHabit()).toBe(2);
    });

    it('counts only persistent shifts as persistent', () => {
        expect(voice.getNbPersistent()).toBe(1);
    });
});
