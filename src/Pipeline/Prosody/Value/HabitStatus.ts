/** Whether the patient's habit can be used yet, and how reliable this encounter is for comparison. */
export class HabitStatus {
    /** The band arms from this many comparable encounters. */
    public static readonly REQUIRED_ENCOUNTERS = 5;
    /** The baseline window keeps growing until it holds this many encounters. */
    public static readonly MAX_ENCOUNTERS = 10;

    public constructor(
        public readonly nbComparableEncounters: number,
        public readonly spokenMinutes: number,
        public readonly hasSufficientVoicedCoverage: boolean,
    ) {}

    public getNbMissing(): number {
        return Math.max(0, HabitStatus.REQUIRED_ENCOUNTERS - this.nbComparableEncounters);
    }

    public hasHabit(): boolean {
        return this.getNbMissing() === 0;
    }
}
