/** The habit band of one measure as the chart draws it: its low and high bounds,
 * null while the habit is unknown, the range label and what a grey dot means. */
export class HabitRangeView {
    public constructor(
        public readonly low: number | null,
        public readonly high: number | null,
        public readonly rangeLabel: string | null,
        /** What a grey dot means, which depends on whether a habit exists. */
        public readonly usualLabel: string,
    ) {}

    /** The band middle when the habit is known, null otherwise. */
    public getMiddle(): number | null {
        if (!this.hasBand()) {
            return null;
        }

        return ((this.low as number) + (this.high as number)) / 2;
    }

    public hasBand(): boolean {
        return this.low !== null && this.high !== null;
    }
}
