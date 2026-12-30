import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { VaultRecoveryCause } from './Value/VaultRecoveryCause';
import { VaultRecoveryView } from './Value/VaultRecoveryView';

/** VaultRecoveryPresenter - the recovery screen wording: the reset failure
 * message and the default cause while the boot names nothing yet. */
export class VaultRecoveryPresenter {
    public constructor(private readonly localization: Localization) {}

    public getResetFailedMessage(): string {
        return this.localization.getLL().vaultRecovery.errorReset();
    }

    public getView(
        cause: VaultRecoveryCause | null,
        isAwaitingConfirmation: boolean,
        isBusy: boolean,
        error: string | undefined,
    ): VaultRecoveryView {
        return new VaultRecoveryView(
            cause ?? VaultRecoveryCause.InterruptedSetup,
            isAwaitingConfirmation,
            isBusy,
            error ?? null,
        );
    }
}

Container.register(VaultRecoveryPresenter, () => new VaultRecoveryPresenter(Container.get(Localization)));
