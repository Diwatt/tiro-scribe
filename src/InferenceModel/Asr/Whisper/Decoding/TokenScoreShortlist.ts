/**
 * TokenScoreShortlist – the tokens scored close to the best text score during
 * one decode step: enough to measure how sure the model is of its pick, since
 * every other token's share is negligible. Capped, trimmed back to the close
 * scores when full, and reused between steps: clear it before each scan.
 */
export class TokenScoreShortlist {
    /** A token scoring more than this below the best one is left out of the
     * sureness measure: its share of the total stays negligible. */
    public static readonly NEGLIGIBLE_SCORE_GAP = 20;
    private static readonly MAX_SHORTLISTED_TOKENS = 1024;

    public readonly tokenIds: number[] = [];
    public readonly tokenScores: number[] = [];

    public constructor() {
        this.clear();
    }

    public clear(): void {
        this.tokenIds.length = 0;
        this.tokenScores.length = 0;
    }

    /** Adds one close-scoring token. If this fills the list (1024), the
     * tokens now far below the running best score are removed: the best may
     * have risen since they were added. */
    public addToken(tokenId: number, score: number, currentBestScore: number): void {
        this.tokenIds.push(tokenId);
        this.tokenScores.push(score);
        if (this.tokenIds.length === TokenScoreShortlist.MAX_SHORTLISTED_TOKENS) {
            this.dropTokensFarBelowBest(currentBestScore);
        }
    }

    private dropTokensFarBelowBest(bestScore: number): void {
        const closeEnoughScore = bestScore - TokenScoreShortlist.NEGLIGIBLE_SCORE_GAP;
        let nbKept = 0;
        for (let index = 0; index < this.tokenIds.length; index++) {
            const tokenScore = this.tokenScores[index] ?? -Infinity;
            if (tokenScore > closeEnoughScore) {
                this.tokenIds[nbKept] = this.tokenIds[index] ?? 0;
                this.tokenScores[nbKept] = tokenScore;
                nbKept += 1;
            }
        }
        this.tokenIds.length = nbKept;
        this.tokenScores.length = nbKept;
    }
}
