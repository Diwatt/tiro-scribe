import type { WhisperModelSetting } from '../Value/WhisperModelSetting';

/**
 * SuppressedTokenLookup – The lookup tables of tokens Whisper must never
 * emit: the permanent suppress list, plus the first-step list (a blank and
 * EOS) folded in on the very first generated step. The picker reads the
 * table directly so excluded tokens still count in the raw comparisons.
 * Mirrors the HF SuppressTokensLogitsProcessor; both lists come from the
 * model's own generation_config.json.
 */
export class SuppressedTokenLookup {
    private firstStep: Uint8Array | null = null;
    private regular: Uint8Array | null = null;

    public constructor(private readonly modelSettings: WhisperModelSetting) {}

    /** The flags for the current step, built once and cached: the permanent
     * suppress list, with the first-step list folded in on the first step. */
    public get(nbTokens: number, isFirstGeneratedStep: boolean): Uint8Array {
        return isFirstGeneratedStep ? this.requireFirstStep(nbTokens) : this.requireRegular(nbTokens);
    }

    private build(tokenIds: readonly number[], nbTokens: number): Uint8Array {
        const flags = new Uint8Array(nbTokens);
        for (const tokenId of tokenIds) {
            if (tokenId >= 0 && tokenId < nbTokens) {
                flags[tokenId] = 1;
            }
        }

        return flags;
    }

    private requireFirstStep(nbTokens: number): Uint8Array {
        if (this.firstStep == null) {
            this.firstStep = this.build(
                [...this.modelSettings.suppressTokens, ...this.modelSettings.beginSuppressTokens],
                nbTokens,
            );
        }

        return this.firstStep;
    }

    private requireRegular(nbTokens: number): Uint8Array {
        if (this.regular == null) {
            this.regular = this.build(this.modelSettings.suppressTokens, nbTokens);
        }

        return this.regular;
    }
}
