/**
 * LearnedRatio - the learned cooldown ratio of one power bucket (charging or on
 * battery) and how many observed passes it was learned over.
 */
export class LearnedRatio {
    public constructor(
        public readonly ratio: number,
        public readonly sessionsObserved: number,
    ) {}
}
