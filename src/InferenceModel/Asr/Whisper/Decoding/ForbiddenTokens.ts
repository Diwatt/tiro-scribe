import type { WhisperModelSettings } from '../WhisperModelSettings';

/**
 * ForbiddenTokens – The tokens Whisper must never emit: the config list
 * `suppress_tokens` (special/formatting artifacts), plus the
 * `begin_suppress_tokens` list (a blank and EOS) on the very first generated
 * step — a segment never opens with a blank or a segment end. The rules read
 * them as lookup tables instead of masking the score array: the mass gate
 * must still weigh their raw scores, exactly like the reference that applies
 * its suppression after the gate. Mirrors the HF SuppressTokensLogitsProcessor;
 * both lists come from the model's own generation_config.json.
 */
export class ForbiddenTokens {
    private firstStepSuppressLookup: Uint8Array | null = null;
    private suppressLookup: Uint8Array | null = null;

    public constructor(private readonly modelSettings: WhisperModelSettings) {}

    /** The lookup of the tokens the current step must never emit: the
     * permanent list, with the first-step list (a blank and EOS) folded into
     * the same table on the first generated step. The scan reads the table
     * directly (a method call per id would dominate the pass), so both lists
     * merge into one cached array instead of two checks per id; nbTokens
     * sizes it on the first call. */
    public getSuppressLookup(nbTokens: number, isFirstGeneratedStep: boolean): Uint8Array {
        return isFirstGeneratedStep
            ? this.requireFirstStepSuppressLookup(nbTokens)
            : this.requireSuppressLookup(nbTokens);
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

    private requireFirstStepSuppressLookup(nbTokens: number): Uint8Array {
        if (this.firstStepSuppressLookup == null) {
            this.firstStepSuppressLookup = this.buildLookup(
                [...this.modelSettings.suppressTokens, ...this.modelSettings.beginSuppressTokens],
                nbTokens,
            );
        }

        return this.firstStepSuppressLookup;
    }

    private requireSuppressLookup(nbTokens: number): Uint8Array {
        if (this.suppressLookup == null) {
            this.suppressLookup = this.buildLookup(this.modelSettings.suppressTokens, nbTokens);
        }

        return this.suppressLookup;
    }
}
