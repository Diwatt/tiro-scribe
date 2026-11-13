import { SuppressTokensLogitProcessor } from './SuppressTokensLogitProcessor';
import { TimestampLogitProcessor } from './TimestampLogitProcessor';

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
    public static apply(
        logits: Float32Array,
        generatedTokens: readonly number[],
        isFirstGeneratedStep: boolean,
        mode: 'notimestamps' | 'timestamps',
        suppressTokens: readonly number[],
    ): void {
        if (mode === 'timestamps') {
            TimestampLogitProcessor.apply(logits, generatedTokens, isFirstGeneratedStep);
        }
        SuppressTokensLogitProcessor.apply(logits, suppressTokens, isFirstGeneratedStep);
    }
}
