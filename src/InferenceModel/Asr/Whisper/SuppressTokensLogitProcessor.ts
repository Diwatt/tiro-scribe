import { TokenScoresMask } from './TokenScoresMask';
import type { WhisperSpecialTokens } from './WhisperSpecialTokens';

/**
 * SuppressTokensLogitProcessor – Forbids the tokens Whisper must never emit:
 * the config list `suppress_tokens` (special/formatting artifacts), plus the
 * `begin_suppress_tokens` list (a blank and EOS) on the very first generated
 * step — a segment never opens with a blank or a segment end. Mirrors the HF
 * SuppressTokensLogitsProcessor; both lists come from the model's own
 * generation_config.json via WhisperSpecialTokens.
 */
export class SuppressTokensLogitProcessor {
    public constructor(private readonly specialTokens: WhisperSpecialTokens) {}

    public apply(logits: Float32Array, isFirstGeneratedStep: boolean): void {
        for (const token of this.specialTokens.suppressTokens) {
            TokenScoresMask.forbidToken(logits, token);
        }
        if (isFirstGeneratedStep) {
            for (const token of this.specialTokens.beginSuppressTokens) {
                TokenScoresMask.forbidToken(logits, token);
            }
        }
    }
}
