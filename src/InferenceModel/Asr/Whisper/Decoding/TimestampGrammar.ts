import type { TokenRuleSetting } from '../Value/TokenRuleSetting';
import type { WhisperModelSetting } from '../Value/WhisperModelSetting';
import { NextTokenRange } from './Value/NextTokenRange';
import { NextTokenRuleInput } from './Value/NextTokenRuleInput';

/**
 * TimestampsMode - which prompt family a segment decodes with: timestamps
 * (text interleaved with per-segment `<|0.00|>`-style tokens) or notimestamps
 * (plain text for the whole segment).
 */
export enum TimestampsMode {
    WithTimestamps = 'timestamps',
    WithoutTimestamps = 'notimestamps',
}

/**
 * TimestampGrammar – the timestamp grammar of a Whisper decode, with the exact
 * semantics of the HF WhisperTimeStampLogitsProcessor: a timestamp opens a
 * segment, the next one closes it, EOS ends the transcript, time never goes
 * back and the no-timestamps marker never leaks. Allowed regions, not masks.
 */
export class TimestampGrammar {
    private readonly tokenRule: TokenRuleSetting;

    public constructor(modelSettings: WhisperModelSetting) {
        this.tokenRule = modelSettings.tokenRule;
    }

    /** The token regions allowed next: the first step opens on an initial
     * timestamp, a closed segment is followed by text, an open one by EOS or a
     * later timestamp, and an emitted timestamp cannot recur. */
    public getAllowedRanges(
        generatedTokens: readonly number[],
        isFirstGeneratedStep: boolean,
        nbTokens: number,
    ): NextTokenRange {
        const grammarState = this.computeGrammarState(generatedTokens, isFirstGeneratedStep, TimestampsMode.WithTimestamps);
        if (grammarState.isFirstStep) {
            return this.getInitialRanges(nbTokens);
        }
        if (grammarState.lastIsTimestamp && grammarState.penultimateIsTimestamp) {
            return this.getClosedSegmentRanges(nbTokens);
        }

        return this.getSegmentRanges(grammarState, nbTokens);
    }

    /** The grammar state derived from the generated tokens with the same
     * semantics as getAllowedRanges (HF counts the penultimate token as a
     * timestamp while fewer than two were generated). */
    public computeGrammarState(
        generatedTokens: readonly number[],
        isFirstGeneratedStep: boolean,
        mode: TimestampsMode,
    ): NextTokenRuleInput {
        const lastIsTimestamp =
            generatedTokens.length >= 1 && this.isTimestamp(generatedTokens, generatedTokens.length - 1);
        const penultimateIsTimestamp =
            generatedTokens.length < 2 || this.isTimestamp(generatedTokens, generatedTokens.length - 2);
        const lastTimestampId = this.lastProducedTimestamp(generatedTokens);

        return new NextTokenRuleInput(
            lastIsTimestamp,
            penultimateIsTimestamp,
            lastTimestampId === null ? -1 : lastTimestampId,
            isFirstGeneratedStep,
            mode === TimestampsMode.WithTimestamps,
        );
    }

    /** First generated step: only the initial timestamps may open the segment. */
    private getInitialRanges(nbTokens: number): NextTokenRange {
        return NextTokenRange.timestampsOnly(
            this.tokenRule.timestampBeginId,
            Math.min(this.tokenRule.timestampBeginId + this.tokenRule.maxInitialTimestampIndex + 1, nbTokens),
        );
    }

    /** Two timestamps in a row close the segment: only text may follow. */
    private getClosedSegmentRanges(nbTokens: number): NextTokenRange {
        return NextTokenRange.textOnly(Math.min(this.tokenRule.timestampBeginId, nbTokens));
    }

    /** Between two timestamps: the open segment waits for its closing timestamp,
     * a closed one for text or the next timestamp. */
    private getSegmentRanges(grammarState: NextTokenRuleInput, nbTokens: number): NextTokenRange {
        const isSegmentOpen = grammarState.lastIsTimestamp;
        const textFirstId = isSegmentOpen ? this.tokenRule.eosId : 0;

        return new NextTokenRange(
            textFirstId,
            Math.min(this.tokenRule.timestampBeginId, nbTokens),
            this.getTimestampsFirstId(grammarState, isSegmentOpen),
            nbTokens,
        );
    }

    private getTimestampsFirstId(grammarState: NextTokenRuleInput, isSegmentOpen: boolean): number {
        if (grammarState.lastTimestampId < 0) {
            return this.tokenRule.timestampBeginId;
        }
        if (isSegmentOpen) {
            // the closing timestamp may repeat the opening one
            return grammarState.lastTimestampId;
        }

        // time never goes back: the next timestamp is strictly later
        return grammarState.lastTimestampId + 1;
    }

    private isTimestamp(tokens: readonly number[], index: number): boolean {
        return tokens[index] !== undefined && tokens[index] >= this.tokenRule.timestampBeginId;
    }

    private lastProducedTimestamp(tokens: readonly number[]): number | null {
        for (let index = tokens.length - 1; index >= 0; index--) {
            const token = tokens[index];
            if (token !== undefined && token >= this.tokenRule.timestampBeginId) {
                return token;
            }
        }

        return null;
    }
}
