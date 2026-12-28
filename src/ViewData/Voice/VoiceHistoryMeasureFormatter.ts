import type { ProsodyMeasureKind } from '@/Pipeline';
import type { VoiceHistoryPointFormatter } from './VoiceHistoryPointFormatter';

/** One measure's voice history as the screens read it: the points, the habit
 * band and the encounters that stay out of it. */
export class VoiceHistoryMeasureFormatter {
    public constructor(
        public readonly kind: ProsodyMeasureKind,
        public readonly name: string,
        public readonly unit: string,
        public readonly points: readonly VoiceHistoryPointFormatter[],
        public readonly habitLow: number | null,
        public readonly habitHigh: number | null,
        public readonly habitRangeLabel: string | null,
        public readonly latestLabel: string,
        public readonly firstDateLabel: string,
        public readonly lastDateLabel: string,
    ) {}

    public getExcludedPoints(): readonly VoiceHistoryPointFormatter[] {
        return this.points.filter((point) => point.isExcluded);
    }

    /** The value the chart axis runs through: the habit band middle when known, otherwise the values middle. */
    public getAxisValueOf(minValue: number, maxValue: number): number {
        if (this.habitLow !== null && this.habitHigh !== null) {
            return (this.habitLow + this.habitHigh) / 2;
        }

        return (minValue + maxValue) / 2;
    }

    public getLatestComparablePoint(): VoiceHistoryPointFormatter | null {
        const comparable = this.points.filter((point) => !point.isExcluded && point.value !== null);

        return comparable[comparable.length - 1] ?? null;
    }

    public getPlottedPoints(): readonly VoiceHistoryPointFormatter[] {
        return this.points.filter((point) => point.value !== null);
    }

    public hasChange(): boolean {
        return this.getLatestComparablePoint()?.isOutOfHabit ?? false;
    }

    public hasHabit(): boolean {
        return this.habitLow !== null && this.habitHigh !== null;
    }
}
