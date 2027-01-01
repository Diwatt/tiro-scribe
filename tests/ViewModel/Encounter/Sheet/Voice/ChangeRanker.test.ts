import {
    HabitRange,
    MeasureTrend,
    MeasureTrendKind,
    ProsodyMeasure,
    ProsodyMeasureKind,
    ShiftDirection,
} from '@/Pipeline';
import { ChangeRanker } from '@/ViewModel/Encounter/Sheet/Voice/ChangeRanker';
import { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import { VoiceGapLevel } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceGapLevel';

const PITCH_HABIT = new HabitRange(150, 190, 170, 5);

const measureOf = (
    value: number,
    habit: HabitRange | null = PITCH_HABIT,
    trend: MeasureTrend | null = null,
): ProsodyMeasure => new ProsodyMeasure(ProsodyMeasureKind.MedianPitch, value, habit, [], trend);

const changesOf = (measures: readonly ProsodyMeasure[]) => new ChangeRanker().getChanges(measures);

describe('ChangeRanker', () => {
    describe('getChanges', () => {
        it('turns an out-of-habit measure into a change with its habit band, direction and gap', () => {
            const [change] = changesOf([measureOf(196)]);

            expect(change.kind).toBe(ProsodyMeasureKind.MedianPitch);
            expect(change.aspect).toBe(VoiceAspect.Pitch);
            expect(change.habit.habitValue).toBe(170);
            expect(change.habit.low).toBe(150);
            expect(change.habit.high).toBe(190);
            expect(change.shift.value).toBe(196);
            expect(change.shift.direction).toBe(ShiftDirection.Up);
            expect(change.shift.gapRatio).toBeCloseTo(1.3, 6);
            expect(change.shift.level).toBe(VoiceGapLevel.Slight);
        });

        it('measures the gap of a downward change against the lower half of the band', () => {
            const [change] = changesOf([measureOf(120)]);

            expect(change.shift.direction).toBe(ShiftDirection.Down);
            expect(change.shift.gapRatio).toBeCloseTo(2.5, 6);
            expect(change.shift.level).toBe(VoiceGapLevel.Strong);
        });

        it('ranks the changes from the strongest gap', () => {
            const pauses = new ProsodyMeasure(ProsodyMeasureKind.LongPauses, 4, new HabitRange(0, 2, 1, 0.3), []);

            const changes = changesOf([measureOf(196), pauses]);

            expect(changes.map((change) => change.kind)).toEqual([
                ProsodyMeasureKind.LongPauses,
                ProsodyMeasureKind.MedianPitch,
            ]);
        });

        it('keeps a measure inside the habit out of the changes', () => {
            expect(changesOf([measureOf(170)])).toEqual([]);
        });

        it('keeps a measure without habit out of the changes', () => {
            expect(changesOf([measureOf(400, null)])).toEqual([]);
        });

        it('never turns a removed measure into a change, even far out of band', () => {
            const removed = new ProsodyMeasure(ProsodyMeasureKind.RelativeIntensity, 99, new HabitRange(-2, 2, 0, 1), []);

            expect(changesOf([removed])).toEqual([]);
        });

        it('reads a gap as zero when the band has no width on its side', () => {
            const [change] = changesOf([measureOf(180, new HabitRange(160, 170, 170, 1))]);

            expect(change.shift.gapRatio).toBe(0);
            expect(change.shift.level).toBe(VoiceGapLevel.Slight);
        });

        it('counts a change without trend as this encounter only', () => {
            const [change] = changesOf([measureOf(196)]);

            expect(change.nbEncounters).toBe(1);
        });

        it('counts the encounters of the trend when it exists', () => {
            const [change] = changesOf([measureOf(196, PITCH_HABIT, new MeasureTrend(MeasureTrendKind.Above, 3))]);

            expect(change.nbEncounters).toBe(3);
        });
    });

    describe('getLevel', () => {
        it('reads a gap under the clear step as slight', () => {
            expect(new ChangeRanker().getLevel(1.2)).toBe(VoiceGapLevel.Slight);
        });

        it('reads a gap from the clear step as clear', () => {
            expect(new ChangeRanker().getLevel(ChangeRanker.CLEAR_GAP_FROM)).toBe(VoiceGapLevel.Clear);
        });

        it('reads a gap from the strong step as strong', () => {
            expect(new ChangeRanker().getLevel(ChangeRanker.STRONG_GAP_FROM)).toBe(VoiceGapLevel.Strong);
        });
    });
});
