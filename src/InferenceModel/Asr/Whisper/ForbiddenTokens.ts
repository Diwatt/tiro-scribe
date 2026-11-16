import type { WhisperModelSettings } from './WhisperModelSettings';

/**
 * ForbiddenTokens – The tokens Whisper must never emit: the config list
 * `suppress_tokens` (special/formatting artifacts), plus the
 * `begin_suppress_tokens` list (a blank and EOS) on the very first generated
 * step — a segment never opens with a blank or a segment end. The rules read
 * them as a membership test instead of masking the score array: the mass gate
 * must still weigh their raw scores, exactly like the reference that applies
 * its suppression after the gate. Mirrors the HF SuppressTokensLogitsProcessor;
 * both lists come from the model's own generation_config.json.
 */
export class ForbiddenTokens {
    private beginSuppressLookup: Uint8Array | null = null;
    private suppressLookup: Uint8Array | null = null;

    public constructor(private readonly modelSettings: WhisperModelSettings) {}

    /** True when the token sits on a suppression list at this step; nbTokens
     * sizes the lookups on the first call (the vocabulary never changes). */
    public isForbiddenAt(tokenId: number, isFirstGeneratedStep: boolean, nbTokens: number): boolean {
        if (this.requireSuppressLookup(nbTokens)[tokenId] === 1) {
            return true;
        }
        if (!isFirstGeneratedStep) {
            return false;
        }

        return this.requireBeginSuppressLookup(nbTokens)[tokenId] === 1;
    }

    private buildLookup(tokenIds: readonly number[], nbTokens: number): Uint8Array {
        const lookup = new Uint8Array(nbTokens);
        for (const tokenId of tokenIds) {
            if (tokenId >= 0 && tokenId < nbTokens) {
                lookup[tokenId] = 1;
            }
        }

        return lookup;
    }

    private requireBeginSuppressLookup(nbTokens: number): Uint8Array {
        if (this.beginSuppressLookup == null) {
            this.beginSuppressLookup = this.buildLookup(this.modelSettings.beginSuppressTokens, nbTokens);
        }

        return this.beginSuppressLookup;
    }

    private requireSuppressLookup(nbTokens: number): Uint8Array {
        if (this.suppressLookup == null) {
            this.suppressLookup = this.buildLookup(this.modelSettings.suppressTokens, nbTokens);
        }

        return this.suppressLookup;
    }
}
