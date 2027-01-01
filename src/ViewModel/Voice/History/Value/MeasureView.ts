import type { ProsodyMeasureKind } from '@/Pipeline';
import type { HabitRangeView } from './HabitRangeView';
import { PointTone } from './PointTone';
import type { PointView } from './PointView';

/** One measure's voice history as the screens read it: the points, the habit
 * band and what the measure counts. */
export class MeasureView {
    public constructor(
        public readonly kind: ProsodyMeasureKind,
        public readonly name: string,
        public readonly definition: string,
        public readonly points: readonly PointView[],
        public readonly habit: HabitRangeView,
        public readonly firstDateLabel: string,
        public readonly lastDateLabel: string,
    ) {}

    /** The value the chart axis runs through: the habit band middle when known, otherwise the values middle. */
    public getAxisValue(minValue: number, maxValue: number): number {
        return this.habit.getMiddle() ?? (minValue + maxValue) / 2;
    }

    /** The measured points that count, oldest first. */
    public getComparablePoints(): readonly PointView[] {
        return this.points.filter((point) => point.tone !== PointTone.Excluded && point.value !== null);
    }

    public getPlottedPoints(): readonly PointView[] {
        return this.points.filter((point) => point.value !== null);
    }

    public hasHabit(): boolean {
        return this.habit.hasBand();
    }
}
