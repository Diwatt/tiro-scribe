import { TokenScoreShortlist } from './TokenScoreShortlist';
import { BestTextToken } from './Value/BestTextToken';
import type { NextTokenRange } from './Value/NextTokenRange';

/**
 * TextRangeReader – Reads the allowed text range of one decode step in a single
 * pass: the raw best counts every token but the excluded marker, the pickable
 * best skips the suppressed ones, and the close scores feed the shortlist.
 */
export class TextRangeReader {
    private bestRawTextScore = -Infinity;
    private bestTextTokenId = -1;
    private bestTextTokenScore = -Infinity;

    public constructor(
        private readonly values: Float32Array,
        private readonly excludedMarkerId: number,
        private readonly suppressedTokens: Uint8Array,
        private readonly shortlist: TokenScoreShortlist,
    ) {}

    public read(allowedRanges: NextTokenRange): BestTextToken {
        for (let tokenId = allowedRanges.textFirstId; tokenId < allowedRanges.textEndId; tokenId++) {
            this.readToken(tokenId);
        }

        return new BestTextToken(this.bestRawTextScore, this.bestTextTokenId, this.bestTextTokenScore);
    }

    private readToken(tokenId: number): void {
        if (tokenId === this.excludedMarkerId) {
            return;
        }
        const score = this.values[tokenId] ?? -Infinity;
        this.recordRawScore(score);
        if (this.suppressedTokens[tokenId] === 1) {
            return;
        }
        this.recordPickableScore(tokenId, score);
    }

    private recordPickableScore(tokenId: number, score: number): void {
        if (score > this.bestTextTokenScore) {
            this.bestTextTokenScore = score;
            this.bestTextTokenId = tokenId;
        }
        if (score > this.bestTextTokenScore - TokenScoreShortlist.NEGLIGIBLE_SCORE_GAP) {
            this.shortlist.addToken(tokenId, score, this.bestTextTokenScore);
        }
    }

    private recordRawScore(score: number): void {
        if (score > this.bestRawTextScore) {
            this.bestRawTextScore = score;
        }
    }
}
