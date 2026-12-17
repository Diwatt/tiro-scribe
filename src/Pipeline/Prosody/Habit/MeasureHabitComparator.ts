import { Container } from '@/Core/Container';
import { ProsodyMeasure } from '../Measure/Value/ProsodyMeasure';
import type { ProsodyMeasureKind } from '../Measure/Value/ProsodyMeasureKind';
import type { EncounterProsodyMeasurement } from '../Reading/Value/EncounterProsodyMeasurement';
import { HabitRange } from './Value/HabitRange';
import { HabitStatus } from './Value/HabitStatus';
import { MeasureTrend, MeasureTrendKind } from './Value/MeasureTrend';
import { RecentMark } from './Value/RecentMark';
import { ShiftDirection } from './Value/ShiftDirection';

/**
 * MeasureHabitComparator - compares one current measure against the patient's
 * comparable previous encounters: its habit band when armed, the last five
 * recent marks and the same-side persistence trend.
 */
export class MeasureHabitComparator {
    public compare(
        kind: ProsodyMeasureKind,
        value: number,
        previous: readonly EncounterProsodyMeasurement[],
        status: HabitStatus,
    ): ProsodyMeasure {
        const habit = status.hasHabit() ? this.getHabitOf(kind, previous) : null;

        return new ProsodyMeasure(
            kind,
            value,
            habit,
            this.buildRecentMarks(kind, previous, habit),
            this.buildTrend(kind, value, habit, previous),
        );
    }

    /** Last five encounters only: compact display, missing slots while history is shorter. */
    private buildRecentMarks(
        kind: ProsodyMeasureKind,
        previous: readonly EncounterProsodyMeasurement[],
        habit: HabitRange | null,
    ): readonly RecentMark[] {
        const padding = HabitStatus.REQUIRED_ENCOUNTERS - previous.length;
        const marks: RecentMark[] = [];
        for (let slot = 0; slot < HabitStatus.REQUIRED_ENCOUNTERS; slot++) {
            const reading = slot < padding ? null : (previous[slot - padding] as EncounterProsodyMeasurement);
            const value = reading === null ? null : reading.getValueOf(kind);
            if (value === null) {
                marks.push(RecentMark.Missing);
                continue;
            }
            marks.push(habit?.isOutOfRange(value) ? RecentMark.OutOfRange : RecentMark.InRange);
        }

        return marks;
    }

    /** Persistent only after two consecutive encounters out of band on the same side. */
    private buildTrend(
        kind: ProsodyMeasureKind,
        value: number,
        habit: HabitRange | null,
        previous: readonly EncounterProsodyMeasurement[],
    ): MeasureTrend | null {
        if (habit === null) {
            return null;
        }
        const side = habit.getShiftDirectionOf(value);
        if (side === null) {
            return null;
        }
        let streak = 1;
        for (let index = previous.length - 1; index >= 0; index--) {
            const previousValue = (previous[index] as EncounterProsodyMeasurement).getValueOf(kind);
            if (previousValue === null || !habit.isOutOnSide(previousValue, side)) {
                break;
            }
            streak += 1;
        }
        if (streak < MeasureTrend.PERSISTENT_FROM) {
            return null;
        }
        const trendKind = side === ShiftDirection.Up ? MeasureTrendKind.Above : MeasureTrendKind.Below;

        return new MeasureTrend(trendKind, streak);
    }

    /** Null when fewer than five values or an identical history (no usable spread). */
    private getHabitOf(kind: ProsodyMeasureKind, previous: readonly EncounterProsodyMeasurement[]): HabitRange | null {
        const values = previous
            .map((reading) => reading.getValueOf(kind))
            .filter((value): value is number => value !== null);
        if (values.length === 0) {
            return null;
        }

        return HabitRange.of(values);
    }
}

Container.register(MeasureHabitComparator, () => new MeasureHabitComparator());
