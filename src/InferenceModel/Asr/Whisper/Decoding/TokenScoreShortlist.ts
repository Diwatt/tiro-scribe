/**
 * TokenScoreShortlist – The tokens scored close to the best text score during
 * one decode step. They are the only ones needed to measure how sure the
 * model is of its pick: every other token's share is negligible. The list is
 * capped, and trimmed back to the close scores whenever it fills. Reused
 * between steps: clear it before each scan.
 */
export class TokenScoreShortlist {
    /** A token scoring more than this below the best one is ignored in the
     * sureness measure: its share of the total is below e^-20, so leaving out
     * every such token shifts the result by at most nbTokens x e^-20 (about
     * 1.1e-4 relative on the 51,866-token vocabulary). */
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
