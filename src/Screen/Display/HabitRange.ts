/** Usual range of a measure for one patient: 5th–95th percentile of their comparable encounters. */
export class HabitRange {
    public constructor(
        public readonly low: number,
        public readonly high: number,
        public readonly median: number,
    ) {}

    public getWidth(): number {
        return this.high - this.low;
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
}
