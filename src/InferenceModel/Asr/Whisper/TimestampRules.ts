import { NextTokenZones } from './NextTokenZones';
import type { WhisperModelSettings } from './WhisperModelSettings';

/**
 * TimestampRules – The timestamp grammar of a Whisper decode, with the exact
 * semantics of the HF WhisperTimeStampLogitsProcessor the teacher-forcing
 * references were generated with: a timestamp opens a segment, the next one
 * closes it, the segment text sits between the two, EOS ends the transcript,
 * the no-timestamps marker never leaks into a timestamps-mode decode and time
 * never goes back. Instead of masking the score array, it hands the allowed
 * regions out as two contiguous ranges the rules scan. Token ids come from
 * the model's own generation_config.json via WhisperModelSettings.
 */
export class TimestampRules {
    public constructor(private readonly modelSettings: WhisperModelSettings) {}

    /** The token regions allowed after the generated ones: the first generated
     * step must open with one of the initial timestamps and no text; a closed
     * segment (two timestamps in a row) is followed by text only; an open
     * segment (opened by the last timestamp) may only be closed by EOS or a
     * later timestamp; and an emitted timestamp cannot recur. */
    public allowedRegions(
        generatedTokens: readonly number[],
        isFirstGeneratedStep: boolean,
        nbTokens: number,
    ): NextTokenZones {
        const lastIsTimestamp = this.isTimestamp(generatedTokens, generatedTokens.length - 1);
        const penultimateIsTimestamp =
            generatedTokens.length < 2 || this.isTimestamp(generatedTokens, generatedTokens.length - 2);
        const isSegmentOpen = lastIsTimestamp && !penultimateIsTimestamp;
        if (isFirstGeneratedStep) {
            return new NextTokenZones(
                0,
                0,
                this.modelSettings.timestampBeginId,
                Math.min(this.modelSettings.timestampBeginId + this.modelSettings.maxInitialTimestampIndex + 1, nbTokens),
            );
        }
        if (lastIsTimestamp && penultimateIsTimestamp) {
            return new NextTokenZones(0, Math.min(this.modelSettings.timestampBeginId, nbTokens), 0, 0);
        }
        const latestTimestamp = this.lastProducedTimestamp(generatedTokens);
        const timestampsFirstId =
            latestTimestamp == null
                ? this.modelSettings.timestampBeginId
                : isSegmentOpen
                  ? latestTimestamp
                  : latestTimestamp + 1;

        return new NextTokenZones(
            isSegmentOpen ? this.modelSettings.eosId : 0,
            Math.min(this.modelSettings.timestampBeginId, nbTokens),
            timestampsFirstId,
            nbTokens,
        );
    }

    private isTimestamp(tokens: readonly number[], index: number): boolean {
        return tokens[index] >= this.modelSettings.timestampBeginId;
    }

    private lastProducedTimestamp(tokens: readonly number[]): number | null {
        for (let index = tokens.length - 1; index >= 0; index--) {
            const token = tokens[index];
            if (token >= this.modelSettings.timestampBeginId) {
                return token;
            }
        }

        return null;
    }
}
