import { SuppressTokensLogitProcessor } from './SuppressTokensLogitProcessor';
import { TimestampLogitProcessor } from './TimestampLogitProcessor';
import type { WhisperSpecialTokens } from './WhisperSpecialTokens';

/**
 * WhisperDecodeMode - which prompt family a window decodes with: timestamps
 * (text interleaved with per-segment `<|0.00|>`-style tokens) or notimestamps
 * (plain text for the whole window).
 */
export enum WhisperDecodeMode {
    Timestamps = 'timestamps',
    NoTimestamps = 'notimestamps',
}

/**
 * WhisperLogitProcessors – Edits the model's next-token scores before the
 * decode loop picks the winner, so that decoding rules always hold.
 *
 * Plain-language model: to produce each token of the transcript, the model
 * outputs a score for every entry of its ~51k-token vocabulary (these scores
 * are called "logits"); the loop picks the highest score (the argmax). Before
 * that pick, this class forbids (sets to -Infinity) every token that would
 * break the rules, exactly like the HF transformers processors whose output
 * generated the teacher-forcing references:
 * 1. TimestampLogitProcessor (timestamps mode only): a transcript carries
 *    text interleaved with timestamps; time must move forward, text must
 *    follow a closed timestamp pair, and the first token must be an initial
 *    timestamp.
 * 2. SuppressTokensLogitProcessor (every mode): tokens Whisper should never
 *    emit are removed, plus a blank/EOS on the very first step.
 */
export class WhisperLogitProcessors {
    private readonly timestampProcessor: TimestampLogitProcessor;
    private readonly suppressProcessor: SuppressTokensLogitProcessor;

    public constructor(specialTokens: WhisperSpecialTokens) {
        this.timestampProcessor = new TimestampLogitProcessor(specialTokens);
        this.suppressProcessor = new SuppressTokensLogitProcessor(specialTokens);
    }

    public apply(logits: Float32Array, generatedTokens: readonly number[], isFirstGeneratedStep: boolean, mode: WhisperDecodeMode): void {
        if (mode === WhisperDecodeMode.Timestamps) {
            this.timestampProcessor.apply(logits, generatedTokens, isFirstGeneratedStep);
        }
        this.suppressProcessor.apply(logits, isFirstGeneratedStep);
    }
}
