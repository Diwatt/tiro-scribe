import { Container } from '@/Core/Container';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { BiometricKind } from './BiometricKind';
import { UnlockPromptView } from './UnlockPromptView';

/**
 * UnlockPromptFormatter - the unlock gate wording: with a biometric slot the
 * fingerprint/Face ID button leads and the master password sits behind a link;
 * without one the password field shows directly.
 */
export class UnlockPromptFormatter {
    public constructor(private readonly localization: Localization) {}

    public getOf(
        hasBiometricSlot: boolean,
        biometricKind: BiometricKind,
        isPasswordRevealed: boolean,
    ): UnlockPromptView {
        const Ll = this.translationFunctions();
        if (!hasBiometricSlot || isPasswordRevealed) {
            return new UnlockPromptView(true, false, Ll.unlockVault.submit(), false);
        }

        return new UnlockPromptView(false, true, this.getBiometricLabelOf(Ll, biometricKind), true);
    }

    private getBiometricLabelOf(Ll: TranslationFunctions, biometricKind: BiometricKind): string {
        switch (biometricKind) {
            case BiometricKind.FaceId:
                return Ll.unlock.withFaceId();
            case BiometricKind.TouchId:
                return Ll.unlock.withTouchId();
            case BiometricKind.Biometrics:
                return Ll.unlock.withBiometrics();
        }
    }

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }
}

Container.register(UnlockPromptFormatter, () => new UnlockPromptFormatter(Container.get(Localization)));
