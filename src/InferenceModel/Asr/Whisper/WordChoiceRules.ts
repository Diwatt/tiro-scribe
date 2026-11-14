import { ForbiddenTokens } from './ForbiddenTokens';
import { TimestampRules } from './TimestampRules';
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
 * WordChoiceRules – Edits the model's next-token scores before the
 * decode loop picks the winner, so that decoding rules always hold.
 *
 * Plain-language model: to produce each token of the transcript, the model
 * outputs a score for every entry of its ~51k-token vocabulary (these scores
 * are called "logits"); the loop picks the highest score (the argmax). Before
 * that pick, this class forbids (sets to -Infinity) every token that would
 * break the rules, exactly like the HF transformers processors whose output
 * generated the teacher-forcing references:
 * 1. TimestampRules (timestamps mode only): a transcript carries
 *    text interleaved with timestamps; time must move forward, text must
 *    follow a closed timestamp pair, and the first token must be an initial
 *    timestamp.
 * 2. ForbiddenTokens (every mode): tokens Whisper should never
 *    emit are removed, plus a blank/EOS on the very first step.
 */
export class WordChoiceRules {
    private readonly timestampProcessor: TimestampRules;
    private readonly suppressProcessor: ForbiddenTokens;

    public constructor(specialTokens: WhisperModelSettings) {
        this.timestampProcessor = new TimestampRules(specialTokens);
        this.suppressProcessor = new ForbiddenTokens(specialTokens);
    }

    public apply(logits: Float32Array, generatedTokens: readonly number[], isFirstGeneratedStep: boolean, mode: TimestampsMode): void {
        if (mode === TimestampsMode.WithTimestamps) {
            this.timestampProcessor.apply(logits, generatedTokens, isFirstGeneratedStep);
        }
        this.suppressProcessor.apply(logits, isFirstGeneratedStep);
    }
}
