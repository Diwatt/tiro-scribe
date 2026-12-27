/** The patient's habit band of one measure, the interval the encounter analysis compares against. */
export class VoiceHistoryBand {
    public constructor(
        public readonly lower: number,
        public readonly upper: number,
    ) {}

    /** True outside the band, with the same bounds rule as HabitRange. */
    public isOutOfRange(value: number): boolean {
        return value < this.lower || value > this.upper;
    }
}
