/**
 * TurnCoverage - the encounter's turn accounting as the reading exposes it: how
 * many patient turns it holds, how many were voiced, how many were excluded and
 * whether the voiced coverage reaches the policy floor.
 */
export class TurnCoverage {
    public constructor(
        public readonly nbPatientTurns: number,
        public readonly nbVoicedPatientTurns: number,
        public readonly nbExcludedTurns: number,
        public readonly hasSufficientVoicedCoverage: boolean,
    ) {}
}
