import { Container } from '@/Core/Container';
import { type ProsodyMeasure, ShiftDirection } from '@/Pipeline';
import { AspectCatalog } from './AspectCatalog';
import { HabitReference } from './Value/HabitReference';
import { HabitShift } from './Value/HabitShift';
import { VoiceChange } from './Value/VoiceChange';
import { VoiceGapLevel } from './Value/VoiceGapLevel';

/**
 * ChangeRanker - the measures that left the patient's habit, strongest gap
 * first. The gap ratio compares the distance to the habit median with the band
 * half-width (1 = on the band edge); its level turns clear, then strong.
 */
export class ChangeRanker {
    /** [TO BE CALIBRATED ON REAL HISTORIES] gap ratios where the reading turns clear, then strong. */
    public static readonly CLEAR_GAP_FROM = 1.5;
    public static readonly STRONG_GAP_FROM = 2;

    public getChanges(measures: readonly ProsodyMeasure[]): readonly VoiceChange[] {
        return measures
            .map((measure) => this.buildChange(measure))
            .filter((change): change is VoiceChange => change !== null)
            .sort((left, right) => right.shift.gapRatio - left.shift.gapRatio);
    }

    public getLevel(gapRatio: number): VoiceGapLevel {
        if (gapRatio >= ChangeRanker.STRONG_GAP_FROM) {
            return VoiceGapLevel.Strong;
        }

        return gapRatio >= ChangeRanker.CLEAR_GAP_FROM ? VoiceGapLevel.Clear : VoiceGapLevel.Slight;
    }

    private buildChange(measure: ProsodyMeasure): VoiceChange | null {
        const habit = measure.habit;
        const aspect = AspectCatalog.getAspect(measure.kind);
        if (habit === null || aspect === null || !measure.isOutOfHabit()) {
            return null;
        }
        const direction = habit.getShiftDirection(measure.value) ?? ShiftDirection.Up;
        const halfWidth = direction === ShiftDirection.Up ? habit.high - habit.median : habit.median - habit.low;
        const gapRatio = halfWidth > 0 ? Math.abs(measure.value - habit.median) / halfWidth : 0;

        return new VoiceChange(
            measure.kind,
            aspect,
            new HabitReference(habit.median, habit.low, habit.high),
            new HabitShift(measure.value, direction, measure.getRobustZScore(), gapRatio, this.getLevel(gapRatio)),
            measure.trend?.nbEncounters ?? 1,
            measure.recent,
        );
    }
}

Container.register(ChangeRanker, () => new ChangeRanker());
