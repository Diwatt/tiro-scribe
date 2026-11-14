import { ForbiddenTokens } from './ForbiddenTokens';
import { TimestampRules } from './TimestampRules';
import type { TokenScores } from './TokenScores';
import type { WhisperModelSettings } from './WhisperModelSettings';

/**
 * TimestampsMode - which prompt family a window decodes with: timestamps
 * (text interleaved with per-segment `<|0.00|>`-style tokens) or notimestamps
 * (plain text for the whole window).
 */
export enum TimestampsMode {
    WithTimestamps = 'timestamps',
    WithoutTimestamps = 'notimestamps',
}

/**
 * TokenRules – Forbids, before the decode loop picks the best-scored token,
 * every token that would break a decoding rule — exactly like the HF
 * transformers processors that generated the teacher-forcing references:
 * 1. TimestampRules (timestamps mode only): text interleaved with
 *    timestamps; time moves forward, text follows a closed timestamp pair,
 *    and the first token is an initial timestamp.
 * 2. ForbiddenTokens (every mode): tokens Whisper should never emit, plus a
 *    blank/EOS on the very first step.
 */
export class TokenRules {
    private readonly forbiddenTokens: ForbiddenTokens;
    private readonly timestampRules: TimestampRules;

    public constructor(modelSettings: WhisperModelSettings) {
        this.forbiddenTokens = new ForbiddenTokens(modelSettings);
        this.timestampRules = new TimestampRules(modelSettings);
    }

    public apply(
        scores: TokenScores,
        generatedTokens: readonly number[],
        isFirstGeneratedStep: boolean,
        mode: TimestampsMode,
    ): void {
        if (mode === TimestampsMode.WithTimestamps) {
            this.timestampRules.apply(scores, generatedTokens, isFirstGeneratedStep);
        }
        this.forbiddenTokens.apply(scores, isFirstGeneratedStep);
    }
}
