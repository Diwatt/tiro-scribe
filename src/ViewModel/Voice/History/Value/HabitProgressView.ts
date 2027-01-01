/** How many of the encounters needed to know the habit are there, and how many are missing. */
export class HabitProgressView {
    public constructor(
        public readonly nbComparableEncounters: number,
        public readonly nbRequiredEncounters: number,
        public readonly progressLabel: string,
        public readonly missingLabel: string,
    ) {}
}
