/**
 * NextTokenScoreVector – The model's score for every vocabulary token at one
 * generation step (the raw "logits"): the rules read them in a single pass to
 * pick the next token. The buffer is reused between steps: consume the scores
 * before the next one lands.
 */
export class NextTokenScoreVector {
    public constructor(public readonly values: Float32Array) {}

    public getNbTokens(): number {
        return this.values.length;
    }
}
