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
 * TimestampGrammar – The timestamp grammar of a Whisper decode, with the exact
 * semantics of the HF WhisperTimeStampLogitsProcessor the teacher-forcing
 * references were generated with: a timestamp opens a segment, the next one
 * closes it, the segment text sits between the two, EOS ends the transcript,
 * the no-timestamps marker never leaks into a timestamps-mode decode and time
 * never goes back. Instead of masking the score array, it hands the allowed
 * regions out as two contiguous ranges the picker scans. Token ids come from
 * the model's own generation_config.json via WhisperModelSetting.
 */
export class TimestampGrammar {
    public constructor(private readonly modelSettings: WhisperModelSetting) {}

    /** The token regions allowed after the generated ones: the first generated
     * step must open with one of the initial timestamps and no text; a closed
     * segment (two timestamps in a row) is followed by text only; an open
     * segment (opened by the last timestamp) may only be closed by EOS or a
     * later timestamp; and an emitted timestamp cannot recur. */
    public getAllowedRanges(
        generatedTokens: readonly number[],
        isFirstGeneratedStep: boolean,
        nbTokens: number,
    ): NextTokenRange {
        const lastIsTimestamp = this.isTimestamp(generatedTokens, generatedTokens.length - 1);
        const penultimateIsTimestamp =
            generatedTokens.length < 2 || this.isTimestamp(generatedTokens, generatedTokens.length - 2);
        const isSegmentOpen = lastIsTimestamp && !penultimateIsTimestamp;
        if (isFirstGeneratedStep) {
            return NextTokenRange.timestampsOnly(
                this.modelSettings.timestampBeginId,
                Math.min(
                    this.modelSettings.timestampBeginId + this.modelSettings.maxInitialTimestampIndex + 1,
                    nbTokens,
                ),
            );
        }
        if (lastIsTimestamp && penultimateIsTimestamp) {
            return NextTokenRange.textOnly(Math.min(this.modelSettings.timestampBeginId, nbTokens));
        }
        const latestTimestamp = this.lastProducedTimestamp(generatedTokens);
        let timestampsFirstId: number;
        if (latestTimestamp == null) {
            timestampsFirstId = this.modelSettings.timestampBeginId;
        } else if (isSegmentOpen) {
            // the closing timestamp may repeat the opening one
            timestampsFirstId = latestTimestamp;
        } else {
            // time never goes back: the next timestamp is strictly later
            timestampsFirstId = latestTimestamp + 1;
        }

        let textFirstId = 0;
        if (isSegmentOpen) {
            // an open segment may only be closed by EOS or a later timestamp
            textFirstId = this.modelSettings.eosId;
        }

        return new NextTokenRange(
            textFirstId,
            Math.min(this.modelSettings.timestampBeginId, nbTokens),
            timestampsFirstId,
            nbTokens,
        );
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

    private isTimestamp(tokens: readonly number[], index: number): boolean {
        return tokens[index] !== undefined && tokens[index] >= this.modelSettings.timestampBeginId;
    }

    private lastProducedTimestamp(tokens: readonly number[]): number | null {
        for (let index = tokens.length - 1; index >= 0; index--) {
            const token = tokens[index];
            if (token !== undefined && token >= this.modelSettings.timestampBeginId) {
                return token;
            }
        }

        return null;
    }
}
