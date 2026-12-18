import { AsrException } from '@/Exception';
import type { WhisperModelSetting } from '../Value/WhisperModelSetting';
import { ChosenToken } from './ChosenToken';
import { TimestampGrammar, TimestampsMode } from './TimestampGrammar';
import { TokenScoreShortlist } from './TokenScoreShortlist';
import { SuppressedTokenLookup } from './SuppressedTokenLookup';
import { BestTextToken } from './Value/BestTextToken';
import { BestTimestampToken } from './Value/BestTimestampToken';
import { NextTokenRange } from './Value/NextTokenRange';
import type { NextTokenScoreVector } from './Value/NextTokenScoreVector';

/**
 * NextTokenPicker – Picks the next token and measures how sure the model is,
 * in one reading of the scores: timestamps win when their combined score
 * beats the best raw text score. Nothing is allocated per token.
 */
export class NextTokenPicker {
    private readonly shortlist = new TokenScoreShortlist();
    private readonly decision = new ChosenToken();
    private readonly suppressedTokenLookup: SuppressedTokenLookup;
    private readonly timestampGrammar: TimestampGrammar;

    public constructor(private readonly modelSettings: WhisperModelSetting) {
        this.suppressedTokenLookup = new SuppressedTokenLookup(modelSettings);
        this.timestampGrammar = new TimestampGrammar(modelSettings);
        modelSettings.validateLayout();
    }

    public decideNextToken(
        scores: NextTokenScoreVector,
        generatedTokens: readonly number[],
        isFirstGeneratedStep: boolean,
        mode: TimestampsMode,
    ): ChosenToken {
        let allowedRanges: NextTokenRange;
        if (mode === TimestampsMode.WithTimestamps) {
            allowedRanges = this.timestampGrammar.getAllowedRanges(
                generatedTokens,
                isFirstGeneratedStep,
                scores.getNbTokens(),
            );
        } else {
            allowedRanges = NextTokenRange.allowAll(scores.getNbTokens());
        }
        this.shortlist.clear();
        const bestText = this.readTextRange(scores.values, allowedRanges, isFirstGeneratedStep, mode);
        const bestTimestamp = this.readTimestampRange(scores.values, allowedRanges);
        // When the timestamp tokens' combined score beats the best raw text
        // score, the pick is a timestamp even if a text token scores higher
        // (the reference zeroes the whole text side in that case).
        const timestampsWinOnTotal = bestTimestamp.combinedTimestampScore > bestText.bestRawTextScore;
        let chosenTokenId: number;
        let chosenScore: number;
        if (timestampsWinOnTotal || bestTimestamp.bestTimestampTokenScore > bestText.bestTextTokenScore) {
            chosenTokenId = bestTimestamp.bestTimestampTokenId;
            chosenScore = bestTimestamp.bestTimestampTokenScore;
        } else {
            chosenTokenId = bestText.bestTextTokenId;
            chosenScore = bestText.bestTextTokenScore;
        }
      
        if (chosenTokenId < 0) {
            throw new AsrException('Whisper decode step found no allowed token: the rules forbid the whole vocabulary');
        }
      
        const logShare = this.getLogShareOfPick(
            chosenScore,
            bestTimestamp.combinedTimestampScore,
            timestampsWinOnTotal,
        );
        this.decision.prepare(chosenTokenId, logShare);

        return this.decision;
    }

    /** How sure the model is of the pick (log of its share): the shortlisted
     * text tokens within the negligible gap, plus the combined timestamps. */
    private getLogShareOfPick(
        chosenScore: number,
        combinedTimestampScore: number,
        timestampsWinOnTotal: boolean,
    ): number {
        let shareSum = 0;
        // timestamps winning zeroes the text side, like in the reference
        if (!timestampsWinOnTotal) {
            for (const score of this.shortlist.tokenScores) {
                if (score > chosenScore - TokenScoreShortlist.NEGLIGIBLE_SCORE_GAP) {
                    shareSum += Math.exp(score - chosenScore);
                }
            }
        }
        shareSum += Math.exp(combinedTimestampScore - chosenScore);

        return -Math.log(shareSum);
    }

    /** The combined score of a whole range of tokens: every token's share is
     * added, then converted back to the score scale. An empty range (best
     * score -Infinity) combines to -Infinity: it holds no share at all. */
    private getCombinedScoreOf(values: Float32Array, firstId: number, endId: number, bestScore: number): number {
        if (bestScore === -Infinity) {
            return -Infinity;
        }
        let shareSum = 0;
        for (let tokenId = firstId; tokenId < endId; tokenId++) {
            shareSum += Math.exp((values[tokenId] ?? -Infinity) - bestScore);
        }

        return bestScore + Math.log(shareSum);
    }

    private readTextRange(
        values: Float32Array,
        allowedRanges: NextTokenRange,
        isFirstGeneratedStep: boolean,
        mode: TimestampsMode,
    ): BestTextToken {
        const suppressedTokens = this.suppressedTokenLookup.get(values.length, isFirstGeneratedStep);
        const excludedMarkerId = mode === TimestampsMode.WithTimestamps ? this.modelSettings.noTimestampsId : -1;
        let bestRawTextScore = -Infinity;
        let bestTextTokenId = -1;
        let bestTextTokenScore = -Infinity;
        for (let tokenId = allowedRanges.textFirstId; tokenId < allowedRanges.textEndId; tokenId++) {
            if (tokenId === excludedMarkerId) {
                continue;
            }
            const score = values[tokenId] ?? -Infinity;
            if (score > bestRawTextScore) {
                // the raw best counts every token, excluded ones included:
                // the comparison with the timestamps uses it as-is
                bestRawTextScore = score;
            }
            if (suppressedTokens[tokenId] === 1) {
                continue;
            }
            if (score > bestTextTokenScore) {
                bestTextTokenScore = score;
                bestTextTokenId = tokenId;
            }
            if (score > bestTextTokenScore - TokenScoreShortlist.NEGLIGIBLE_SCORE_GAP) {
                this.shortlist.addToken(tokenId, score, bestTextTokenScore);
            }
        }

        return new BestTextToken(bestRawTextScore, bestTextTokenId, bestTextTokenScore);
    }

    private readTimestampRange(values: Float32Array, allowedRanges: NextTokenRange): BestTimestampToken {
        let bestTimestampTokenId = -1;
        let bestTimestampTokenScore = -Infinity;
        for (let tokenId = allowedRanges.timestampsFirstId; tokenId < allowedRanges.timestampsEndId; tokenId++) {
            const score = values[tokenId] ?? -Infinity;
            if (score > bestTimestampTokenScore) {
                bestTimestampTokenScore = score;
                bestTimestampTokenId = tokenId;
            }
        }

        return new BestTimestampToken(
            bestTimestampTokenId,
            bestTimestampTokenScore,
            this.getCombinedScoreOf(
                values,
                allowedRanges.timestampsFirstId,
                allowedRanges.timestampsEndId,
                bestTimestampTokenScore,
            ),
        );
    }
}
