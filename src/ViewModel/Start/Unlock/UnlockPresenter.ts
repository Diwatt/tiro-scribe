import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { BiometricKindReader } from '@/Service/BiometricKindReader';
import { UnlockActionFormatter } from './UnlockActionFormatter';
import { UnlockView } from './Value/UnlockView';

/** UnlockPresenter - the unlock gate wording: the biometric or password
 * action, the vault failures and the biometry dialog title. */
export class UnlockPresenter {
    public constructor(
        private readonly localization: Localization,
        private readonly actionFormatter: UnlockActionFormatter,
        private readonly biometricKindReader: BiometricKindReader,
    ) {}

    public getBiometryCancelLabel(): string {
        return this.localization.getLL().unlockVault.biometryCancel();
    }

    public getBiometryTitle(): string {
        return this.localization.getLL().unlockVault.biometryTitle();
    }

    public getBiometryUnavailableMessage(): string {
        return this.localization.getLL().unlockVault.errorBiometryUnavailable();
    }

    public getKeyfileUnreadableMessage(): string {
        return this.localization.getLL().unlockVault.errorKeyfile();
    }

    public getVaultUnavailableMessage(): string {
        return this.localization.getLL().unlockVault.errorVaultUnavailable();
    }

    public getView(
        hasBiometricSlot: boolean,
        isPasswordRevealed: boolean,
        password: string,
        error: string | null,
        isRecoveryOffered: boolean,
        isBusy: boolean,
    ): UnlockView {
        return new UnlockView(
            this.actionFormatter.getView(hasBiometricSlot, this.biometricKindReader.read(), isPasswordRevealed),
            password,
            error,
            isRecoveryOffered,
            isBusy,
        );
    }

    public getWrongPasswordMessage(): string {
        return this.localization.getLL().unlockVault.errorWrongPassword();
    }
}

Container.register(
    UnlockPresenter,
    () =>
        new UnlockPresenter(
            Container.get(Localization),
            Container.get(UnlockActionFormatter),
            Container.get(BiometricKindReader),
        ),
);
