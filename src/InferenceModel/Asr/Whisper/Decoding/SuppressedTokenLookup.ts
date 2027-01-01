import type { WhisperModelSetting } from '../Value/WhisperModelSetting';

/**
 * SuppressedTokenLookup – the lookup tables of tokens Whisper must never emit:
 * the permanent suppress list, plus the first-step list (a blank and EOS)
 * folded in on the first generated step. The picker reads the table directly so
 * excluded tokens still count in the raw comparisons.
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
                [
                    ...this.modelSettings.tokenRule.suppressTokens,
                    ...this.modelSettings.tokenRule.beginSuppressTokens,
                ],
                nbTokens,
            );
        }

        return this.firstStep;
    }

    private requireRegular(nbTokens: number): Uint8Array {
        if (this.regular == null) {
            this.regular = this.build(this.modelSettings.tokenRule.suppressTokens, nbTokens);
        }

        return this.regular;
    }
}
