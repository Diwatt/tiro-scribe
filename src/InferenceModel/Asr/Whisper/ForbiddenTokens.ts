import { TokenScores } from './TokenScores';
import type { WhisperModelSettings } from './WhisperModelSettings';

/**
 * ForbiddenTokens – Forbids the tokens Whisper must never emit:
 * the config list `suppress_tokens` (special/formatting artifacts), plus the
 * `begin_suppress_tokens` list (a blank and EOS) on the very first generated
 * step — a segment never opens with a blank or a segment end. Mirrors the HF
 * SuppressTokensLogitsProcessor; both lists come from the model's own
 * generation_config.json via WhisperModelSettings.
 */
export class ForbiddenTokens {
    public constructor(private readonly specialTokens: WhisperModelSettings) {}

    public apply(logits: Float32Array, isFirstGeneratedStep: boolean): void {
        for (const token of this.specialTokens.suppressTokens) {
            TokenScores.forbidToken(logits, token);
        }
        if (isFirstGeneratedStep) {
            for (const token of this.specialTokens.beginSuppressTokens) {
                TokenScores.forbidToken(logits, token);
            }
        }
    }
}
