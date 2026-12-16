/** One encounter's voiced-turn count and whether it meets the coverage policy. */
export class VoicedCoverage {
    public constructor(
        public readonly nbVoicedPatientTurns: number,
        public readonly hasSufficientCoverage: boolean,
    ) {}
}
