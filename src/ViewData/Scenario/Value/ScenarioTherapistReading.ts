/** Practitioner enrollment state of the pack: whether the therapist voice reference is in place. */
export class ScenarioTherapistReading {
    public constructor(
        public readonly label: string,
        public readonly actionLabel: string | null,
    ) {}
}
