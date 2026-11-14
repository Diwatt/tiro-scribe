/** Whether the patient's habit can be used yet, and how reliable this encounter is for comparison. */
export class HabitStatus {
    public static readonly REQUIRED_ENCOUNTERS = 5;

    private constructor(
        public readonly nbComparableEncounters: number,
        public readonly spokenMinutes: number,
        public readonly isLowNoise: boolean,
    ) {}

    public static create(nbComparableEncounters: number, spokenMinutes: number, isLowNoise: boolean): HabitStatus {
        return new HabitStatus(nbComparableEncounters, spokenMinutes, isLowNoise);
    }

    public getNbMissing(): number {
        return Math.max(0, HabitStatus.REQUIRED_ENCOUNTERS - this.nbComparableEncounters);
    }

    public hasHabit(): boolean {
        return this.getNbMissing() === 0;
    }
}
