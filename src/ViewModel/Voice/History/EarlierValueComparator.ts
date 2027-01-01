import { Container } from '@/Core/Container';
import {
    HabitStatus,
    ShiftDirection,
    type VoiceHistory,
    type VoiceHistoryBand,
    type VoiceHistoryPoint,
    type VoiceHistorySeries,
} from '@/Pipeline';
import { VoiceFormatter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceFormatter';
import { MeasureComparison } from './Value/MeasureComparison';

/**
 * EarlierValueComparator - what stands out in the read encounter. With a
 * habit, a value outside its band; before, a value outside every earlier one,
 * which is only a remark to confirm.
 */
export class EarlierValueComparator {
    /** Under three earlier values, any value would stand out. */
    public static readonly MIN_EARLIER_VALUES = 3;

    /** Null when the read encounter is set aside or not measured, or when too few earlier values count. */
    public compare(series: VoiceHistorySeries, hasHabit: boolean): MeasureComparison | null {
        const current = series.points.find((point) => point.isCurrentEncounter) ?? null;
        if (current === null || current.isExcluded || current.value === null) {
            return null;
        }
        const earlierPoints = series.points.filter((point) => !point.isCurrentEncounter && !point.isExcluded);
        const earlierValues = earlierPoints
            .map((point) => point.value)
            .filter((value): value is number => value !== null)
            .slice(-HabitStatus.MAX_ENCOUNTERS);
        if (earlierValues.length < EarlierValueComparator.MIN_EARLIER_VALUES) {
            return null;
        }

        return hasHabit
            ? this.compareToHabit(series, current.value, earlierPoints, earlierValues)
            : this.compareToEarlierValues(series, current.value, earlierValues);
    }

    public compareAll(history: VoiceHistory): readonly MeasureComparison[] {
        const hasHabit = history.habitStatus.hasHabit();

        return [...history.series.values()]
            .map((series) => this.compare(series, hasHabit))
            .filter((comparison): comparison is MeasureComparison => comparison !== null);
    }

    /** The differences only, strongest first. */
    public getDifferences(comparisons: readonly MeasureComparison[]): readonly MeasureComparison[] {
        return comparisons
            .filter((comparison) => comparison.direction !== null)
            .sort((left, right) => right.gap - left.gap);
    }

    /** Compared as displayed, so that a difference never reads as twice the same figure. */
    private compareToEarlierValues(
        series: VoiceHistorySeries,
        value: number,
        earlierValues: readonly number[],
    ): MeasureComparison {
        const shownValue = VoiceFormatter.roundValue(series.kind, value);
        const shownEarlierValues = earlierValues.map((earlier) => VoiceFormatter.roundValue(series.kind, earlier));
        const lowest = Math.min(...shownEarlierValues);
        const highest = Math.max(...shownEarlierValues);
        const usualValue = this.getMedian(earlierValues);
        const spread = Math.max(highest - lowest, VoiceFormatter.getDisplayStep(series.kind));

        return new MeasureComparison(
            series.kind,
            value,
            usualValue,
            this.getDirection(shownValue, lowest, highest),
            Math.abs(value - usualValue) / spread,
            1,
        );
    }

    private compareToHabit(
        series: VoiceHistorySeries,
        value: number,
        earlierPoints: readonly VoiceHistoryPoint[],
        earlierValues: readonly number[],
    ): MeasureComparison {
        const band = series.habit;
        const usualValue = this.getMedian(earlierValues);
        const direction = band === null ? null : this.getDirection(value, band.lower, band.upper);
        if (band === null || direction === null) {
            return new MeasureComparison(series.kind, value, usualValue, null, 0, 1);
        }
        const halfWidth = (band.upper - band.lower) / 2;

        return new MeasureComparison(
            series.kind,
            value,
            usualValue,
            direction,
            halfWidth > 0 ? Math.abs(value - usualValue) / halfWidth : 0,
            this.countEncounters(earlierPoints, band, direction),
        );
    }

    private countEncounters(
        earlierPoints: readonly VoiceHistoryPoint[],
        band: VoiceHistoryBand,
        direction: ShiftDirection,
    ): number {
        let nbEncounters = 1;
        for (const point of [...earlierPoints].reverse()) {
            if (point.value === null || this.getDirection(point.value, band.lower, band.upper) !== direction) {
                break;
            }
            nbEncounters += 1;
        }

        return nbEncounters;
    }

    private getDirection(value: number, lowest: number, highest: number): ShiftDirection | null {
        if (value > highest) {
            return ShiftDirection.Up;
        }

        return value < lowest ? ShiftDirection.Down : null;
    }

    private getMedian(values: readonly number[]): number {
        const sorted = [...values].sort((left, right) => left - right);
        const middle = Math.floor(sorted.length / 2);
        const upper = sorted[middle] as number;

        return sorted.length % 2 === 1 ? upper : ((sorted[middle - 1] as number) + upper) / 2;
    }
}

Container.register(EarlierValueComparator, () => new EarlierValueComparator());
