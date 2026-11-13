import { TimestampLogitProcessor } from './TimestampLogitProcessor';
import { TokenScoresMask } from './TokenScoresMask';

/**
 * SuppressTokensLogitProcessor – Forbids the tokens Whisper must never emit
 * (config list `suppress_tokens`: special/formatting artifacts), plus the
 * `begin_suppress_tokens` list (a blank and EOS) on the very first generated
 * step — a segment never opens with a blank or a segment end. Mirrors the HF
 * SuppressTokensLogitsProcessor.
 */
export class SuppressTokensLogitProcessor {
    public static readonly BEGIN_SUPPRESS_TOKENS: readonly number[] = [220, TimestampLogitProcessor.EOS];

    public static apply(logits: Float32Array, suppressTokens: readonly number[], isFirstGeneratedStep: boolean): void {
        for (const token of suppressTokens) {
            TokenScoresMask.forbidToken(logits, token);
        }
        if (isFirstGeneratedStep) {
            for (const token of SuppressTokensLogitProcessor.BEGIN_SUPPRESS_TOKENS) {
                TokenScoresMask.forbidToken(logits, token);
            }
        }
    }
}
