import { AsrException } from '@/Exception';
import type { ChosenToken } from './ChosenToken';
import { TokenScoreShortlist } from './TokenScoreShortlist';
import type { BestTextToken } from './Value/BestTextToken';
import type { BestTimestampToken } from './Value/BestTimestampToken';

/**
 * DecodeStepReading – What one decode step read from the scores: the best text
 * token, the best timestamp token and the shortlisted text scores. The winner
 * between the two sides and the confidence of that pick are decided here.
 */
export class DecodeStepReading {
    public constructor(
        private readonly bestText: BestTextToken,
        private readonly bestTimestamp: BestTimestampToken,
        private readonly shortlist: TokenScoreShortlist,
    ) {}

    public pickChosenToken(decision: ChosenToken): ChosenToken {
        const timestampsWinOnTotal = this.isTimestampDominant();
        const isTimestampWinner = timestampsWinOnTotal || this.isBestTimestampAboveBestText();
        const chosenTokenId = isTimestampWinner
            ? this.bestTimestamp.bestTimestampTokenId
            : this.bestText.bestTextTokenId;
        if (chosenTokenId < 0) {
            throw new AsrException('Whisper decode step found no allowed token: the rules forbid the whole vocabulary');
        }
        const chosenScore = isTimestampWinner
            ? this.bestTimestamp.bestTimestampTokenScore
            : this.bestText.bestTextTokenScore;
        decision.prepare(chosenTokenId, this.getLogShareOfPick(chosenScore, timestampsWinOnTotal));

        return decision;
    }

    /** How sure the model is of the pick (log of its share): the shortlisted
     * text tokens within the negligible gap, plus the combined timestamps. */
    private getLogShareOfPick(chosenScore: number, timestampsWinOnTotal: boolean): number {
        let shareSum = 0;
        // timestamps winning zeroes the text side, like in the reference
        if (!timestampsWinOnTotal) {
            for (const score of this.shortlist.tokenScores) {
                if (score > chosenScore - TokenScoreShortlist.NEGLIGIBLE_SCORE_GAP) {
                    shareSum += Math.exp(score - chosenScore);
                }
            }
        }
        shareSum += Math.exp(this.bestTimestamp.combinedTimestampScore - chosenScore);

        return -Math.log(shareSum);
    }

    private isBestTimestampAboveBestText(): boolean {
        return this.bestTimestamp.bestTimestampTokenScore > this.bestText.bestTextTokenScore;
    }

    /** When the timestamp tokens' combined score beats the best raw text
     * score, the pick is a timestamp even if a text token scores higher
     * (the reference zeroes the whole text side in that case). */
    private isTimestampDominant(): boolean {
        return this.bestTimestamp.combinedTimestampScore > this.bestText.bestRawTextScore;
    }
}
