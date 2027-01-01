/** What the comparison against the habit rests on: the encounters the habit
 * counts, the minutes spoken and the turns excluded from the measures. */
export class HabitBasis {
    public constructor(
        public readonly nbHabitEncounters: number,
        public readonly spokenMinutes: number,
        public readonly nbExcludedTurns: number,
    ) {}
}
