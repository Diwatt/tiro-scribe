/** Whether the patient's habit can be used yet, and how reliable this encounter is for comparison. */
export class HabitStatus {
    public static readonly REQUIRED_ENCOUNTERS = 5;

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
