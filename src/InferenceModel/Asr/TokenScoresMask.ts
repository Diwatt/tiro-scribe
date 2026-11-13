/**
 * TokenScoresMask – Editing helpers over the model's next-token scores
 * ("logits"): one score per vocabulary token, where the decode loop will pick
 * the highest. Setting a score to -Infinity forbids that token from ever
 * being picked, as long as any finite score remains. Out-of-range indices are
 * clamped instead of corrupting the typed array.
 */
export class TokenScoresMask {
    public static forbidToken(logits: Float32Array, tokenIndex: number): void {
        if (tokenIndex >= 0 && tokenIndex < logits.length) {
            logits[tokenIndex] = -Infinity;
        }
    }

    public static forbidRange(logits: Float32Array, startIndex: number, endExclusive: number): void {
        const first = Math.max(startIndex, 0);
        const last = Math.min(endExclusive, logits.length);
        for (let index = first; index < last; index++) {
            logits[index] = -Infinity;
        }
    }
}
