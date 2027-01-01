/** RegisterClassification - how many of the encounter's turns the register
 * classifier filed under one register, under none (mixed) or left out. */
export class RegisterClassification {
    public constructor(
        public readonly nbClassifiedTurns: number,
        public readonly nbMixedTurns: number,
        public readonly nbExcludedTurns: number,
    ) {}
}
