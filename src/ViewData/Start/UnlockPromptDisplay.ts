import { Container } from '@/Core/Container';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { BiometricKind } from './BiometricKind';
import { UnlockPromptView } from './UnlockPromptView';

/**
 * UnlockPromptDisplay - the unlock gate wording: with a biometric slot the
 * fingerprint/Face ID button leads and the master password sits behind a link;
 * without one the password field shows directly.
 */
export class UnlockPromptDisplay {
    public constructor(private readonly localization: Localization) {}

    public getOf(hasBiometricSlot: boolean, biometricKind: BiometricKind, isPasswordRevealed: boolean): UnlockPromptView {
        const LL = this.translationFunctions();
        if (!hasBiometricSlot || isPasswordRevealed) {
            return new UnlockPromptView(true, false, LL.unlockVault.submit(), false);
        }

        return new UnlockPromptView(false, true, this.getBiometricLabelOf(LL, biometricKind), true);
    }

    private getBiometricLabelOf(LL: TranslationFunctions, biometricKind: BiometricKind): string {
        switch (biometricKind) {
            case BiometricKind.FaceId:
                return LL.unlock.withFaceId();
            case BiometricKind.TouchId:
                return LL.unlock.withTouchId();
            case BiometricKind.Biometrics:
                return LL.unlock.withBiometrics();
        }
    }

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }
}

Container.register(UnlockPromptDisplay, () => new UnlockPromptDisplay(Container.get(Localization)));
