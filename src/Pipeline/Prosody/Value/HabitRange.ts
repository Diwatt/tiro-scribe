/**
 * HabitRange - the patient's usual band for one measure: the 5th and 95th
 * percentiles of their comparable encounters, with the median in the middle.
 */
import { Statistics } from '@/Math';

export class HabitRange {
    public constructor(
        public readonly low: number,
        public readonly high: number,
        public readonly median: number,
    ) {}

    public static of(values: readonly number[]): HabitRange {
        return new HabitRange(
            Statistics.getPercentileOf(values, 5),
            Statistics.getPercentileOf(values, 95),
            Statistics.getMedianOf(values),
        );
    }

    public getExcess(value: number): number {
        if (value > this.high) {
            return value - this.high;
        }
        if (value < this.low) {
            return value - this.low;
        }

        return 0;
    }

    public getWidth(): number {
        return this.high - this.low;
    }

    public isOutOfRange(value: number): boolean {
        return this.getExcess(value) !== 0;
    }
}
