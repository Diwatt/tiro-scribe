/**
 * TokenScores – The model's score for every vocabulary token at one
 * generation step (the raw "logits"): the decode loop picks the highest.
 * Forbidding a token sets its score to -Infinity so it can never be picked
 * while any finite score remains. Out-of-range ids are clamped instead of
 * corrupting the typed array.
 */
export class TokenScores {
    public constructor(public readonly values: Float32Array) {}

    public forbid(tokenId: number): void {
        if (tokenId >= 0 && tokenId < this.values.length) {
            this.values[tokenId] = -Infinity;
        }
    }

    public forbidRange(firstTokenId: number, endTokenId: number): void {
        const first = Math.max(firstTokenId, 0);
        const end = Math.min(endTokenId, this.values.length);
        for (let tokenId = first; tokenId < end; tokenId++) {
            this.values[tokenId] = -Infinity;
        }
    }

    public getNbTokens(): number {
        return this.values.length;
    }

    /** Greedy decoding (argmax): the highest score wins, the lowest id wins a tie. */
    public pickBest(): number {
        let best = 0;
        for (let tokenId = 1; tokenId < this.values.length; tokenId++) {
            if (this.values[tokenId] > this.values[best]) {
                best = tokenId;
            }
        }

        return best;
    }

    /** ln of the softmax probability at the picked token over the current
     * scores — call right after the rules are applied, on the token pickBest
     * chose (forbidden ids sit at -Infinity and carry zero probability). */
    public logProbabilityOf(tokenId: number): number {
        let bestScore = -Infinity;
        for (const score of this.values) {
            if (score > bestScore) {
                bestScore = score;
            }
        }
        let totalWeight = 0;
        for (const score of this.values) {
            totalWeight += Math.exp(score - bestScore);
        }

        return this.values[tokenId] - bestScore - Math.log(totalWeight);
    }
}
