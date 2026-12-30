import { Container } from '@/Core/Container';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { BiometricKind } from '@/Service/Value/BiometricKind';
import { UnlockActionView } from './Value/UnlockActionView';

/**
 * UnlockActionFormatter - the unlock gate wording: with a biometric slot the
 * fingerprint/Face ID button leads and the master password sits behind a link;
 * without one the password field shows directly.
 */
export class UnlockActionFormatter {
    public constructor(private readonly localization: Localization) {}

    public getView(
        hasBiometricSlot: boolean,
        biometricKind: BiometricKind,
        isPasswordRevealed: boolean,
    ): UnlockActionView {
        const Ll = this.localization.getLL();
        if (!hasBiometricSlot || isPasswordRevealed) {
            return new UnlockActionView(true, false, Ll.unlockVault.submit(), false);
        }

        return new UnlockActionView(false, true, this.getBiometricLabel(Ll, biometricKind), true);
    }

    private getBiometricLabel(Ll: TranslationFunctions, biometricKind: BiometricKind): string {
        switch (biometricKind) {
            case BiometricKind.FaceId:
                return Ll.unlock.withFaceId();
            case BiometricKind.TouchId:
                return Ll.unlock.withTouchId();
            case BiometricKind.Biometrics:
                return Ll.unlock.withBiometrics();
        }
    }
}

Container.register(UnlockActionFormatter, () => new UnlockActionFormatter(Container.get(Localization)));
