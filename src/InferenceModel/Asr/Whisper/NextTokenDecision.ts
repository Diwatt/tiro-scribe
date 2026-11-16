/**
 * NextTokenDecision – What one decode step emits: the picked token id and the
 * ln probability the model measured for it (the per-token confidence the
 * transcript segments aggregate).
 */
export class NextTokenDecision {
    public constructor(
        public readonly token: number,
        public readonly logProbability: number,
    ) {}
}
