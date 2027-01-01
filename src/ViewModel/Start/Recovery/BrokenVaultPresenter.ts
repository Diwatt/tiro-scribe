import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { BrokenVaultCause } from './Value/BrokenVaultCause';
import { BrokenVaultView } from './Value/BrokenVaultView';

/** BrokenVaultPresenter - the recovery screen wording: the reset failure
 * message and the default cause while the boot names nothing yet. */
export class BrokenVaultPresenter {
    public constructor(private readonly localization: Localization) {}

    public getResetFailedMessage(): string {
        return this.localization.getLL().vaultRecovery.errorReset();
    }

    public getView(
        cause: BrokenVaultCause | null,
        isAwaitingConfirmation: boolean,
        isBusy: boolean,
        error: string | undefined,
    ): BrokenVaultView {
        return new BrokenVaultView(
            cause ?? BrokenVaultCause.InterruptedSetup,
            isAwaitingConfirmation,
            isBusy,
            error ?? null,
        );
    }
}

Container.register(BrokenVaultPresenter, () => new BrokenVaultPresenter(Container.get(Localization)));
