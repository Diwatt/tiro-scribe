/** The token the rules allow and the log-probability the model measured for it. */
export class ChosenToken {
    public constructor(
        public readonly tokenId: number,
        public readonly logProbability: number,
    ) {}
}
