/** The patient's habit on one measure as a change compares against it: the habit
 * value in the middle of the band, and the two bounds of that band. */
export class HabitReference {
    public constructor(
        public readonly habitValue: number,
        public readonly low: number,
        public readonly high: number,
    ) {}
}
