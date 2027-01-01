import type { WhisperModelSetting } from '../Value/WhisperModelSetting';
import { ChosenToken } from './ChosenToken';
import { DecodeStepReading } from './DecodeStepReading';
import { SuppressedTokenLookup } from './SuppressedTokenLookup';
import { TextRangeReader } from './TextRangeReader';
import { type TimestampGrammar, TimestampsMode } from './TimestampGrammar';
import { TokenScoreShortlist } from './TokenScoreShortlist';
import type { BestTextToken } from './Value/BestTextToken';
import { BestTimestampToken } from './Value/BestTimestampToken';
import { NextTokenRange } from './Value/NextTokenRange';
import type { NextTokenScoreVector } from './Value/NextTokenScoreVector';

/**
 * TypeScriptTokenPicker – The pure TypeScript token picker used when the native
 * TiroDsp module is unavailable: grammar ranges, suppression table, shortlist
 * and the reading of one decode step, all in one pass over the scores.
 */
export class TypeScriptTokenPicker {
    private readonly decision = new ChosenToken();
    private readonly shortlist = new TokenScoreShortlist();
    private readonly suppressedTokenLookup: SuppressedTokenLookup;

    public constructor(
        private readonly modelSettings: WhisperModelSetting,
        private readonly timestampGrammar: TimestampGrammar,
    ) {
        this.suppressedTokenLookup = new SuppressedTokenLookup(modelSettings);
    }

    public pick(
        scores: NextTokenScoreVector,
        generatedTokens: readonly number[],
        isFirstGeneratedStep: boolean,
        mode: TimestampsMode,
    ): ChosenToken {
        const allowedRanges = this.getAllowedRanges(scores, generatedTokens, isFirstGeneratedStep, mode);
        this.shortlist.clear();
        const bestText = this.readTextRange(scores.values, allowedRanges, isFirstGeneratedStep, mode);
        const bestTimestamp = this.readTimestampRange(scores.values, allowedRanges);
        const reading = new DecodeStepReading(bestText, bestTimestamp, this.shortlist);

        return reading.pickChosenToken(this.decision);
    }

    private getAllowedRanges(
        scores: NextTokenScoreVector,
        generatedTokens: readonly number[],
        isFirstGeneratedStep: boolean,
        mode: TimestampsMode,
    ): NextTokenRange {
        if (mode === TimestampsMode.WithTimestamps) {
            return this.timestampGrammar.getAllowedRanges(generatedTokens, isFirstGeneratedStep, scores.getNbTokens());
        }

        return NextTokenRange.allowAll(scores.getNbTokens());
    }

    /** The combined score of a whole range of tokens: every token's share is
     * added, then converted back to the score scale. An empty range (best
     * score -Infinity) combines to -Infinity: it holds no share at all. */
    private getCombinedScore(values: Float32Array, firstId: number, endId: number, bestScore: number): number {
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
        const excludedMarkerId =
            mode === TimestampsMode.WithTimestamps ? this.modelSettings.tokenRule.noTimestampsId : -1;
        const reader = new TextRangeReader(values, excludedMarkerId, suppressedTokens, this.shortlist);

        return reader.read(allowedRanges);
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
            this.getCombinedScore(
                values,
                allowedRanges.timestampsFirstId,
                allowedRanges.timestampsEndId,
                bestTimestampTokenScore,
            ),
        );
    }
}
