/**
 * AccountRestoreState – ViewModel for the vault restore (recovery-kit path).
 * Scope: a Therapist row present on this device while the master key is
 * missing from SecureStore (OS backup restore, wiped keychain). Unwraps the
 * master key with the recovery code, re-wraps it under a new password and
 * reopens the session. Cross-device restore of an encrypted bundle (DB file +
 * wrapped keys) is a separate upcoming feature, not handled here.
 */

import { observable } from '@legendapp/state';
import { AppRouter } from '@/Core/AppRouter';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { VaultRestoreException, VaultRestoreFailure } from '@/Exception';
import { Localization } from '@/Localization';
import { TherapistRepository } from '@/Repository';
import { MasterKeyVault, RecoveryCode, TherapistAccount } from '@/Security';
import { AbstractState } from '@/State/Onboarding/AbstractState';
import { AppStartup } from '@/State/Start/AppStartup';

export class AccountRestoreState extends AbstractState {
    public readonly recoveryCode = observable<string>('');
    public readonly newPassword = observable<string>('');

    public constructor(
        logger: AppLogger,
        private readonly repository: TherapistRepository,
        private readonly forge: TherapistAccount,
        private readonly vault: MasterKeyVault,
        private readonly appStartup: AppStartup,
        private readonly router: AppRouter,
        private readonly localization: Localization,
    ) {
        super(logger);
    }

    public async restore(): Promise<void> {
        await this.runAsyncAction(() => this.runRestore());
    }

    public reset(): void {
        super.reset();
        this.recoveryCode.set('');
        this.newPassword.set('');
    }

    private async openMainScreen(): Promise<void> {
        await this.appStartup.run();
        try {
            this.router.replace('/main');
        } catch (navError: unknown) {
            this.logger.debug('[AccountRestoreState] navigation to /main failed', { navError });
        }
        this.logger.debug('[AccountRestoreState] restore success');
    }

    /** Unwraps the master key and opens the session; throws VaultRestoreException
     * when the restore cannot proceed — runRestore maps the failure to the
     * localized error. */
    private async restoreSession(): Promise<void> {
        const therapist = await this.repository.findCurrent();
        if (therapist == null) {
            throw new VaultRestoreException(VaultRestoreFailure.NoVault, 'No therapist row exists on this device');
        }

        let masterKey: string;
        try {
            masterKey = this.forge.recover(
                therapist,
                RecoveryCode.canonicalize(this.recoveryCode.get()),
                this.newPassword.get(),
            );
        } catch (error: unknown) {
            // A wrong recovery code fails the GCM integrity check inside decrypt.
            this.logger.debug('[AccountRestoreState] recovery code rejected', {
                error: error instanceof Error ? error.message : String(error),
            });
            throw new VaultRestoreException(
                VaultRestoreFailure.InvalidCode,
                'The recovery code does not decrypt the master key',
                error instanceof Error ? error : undefined,
            );
        }

        try {
            await this.repository.persist(therapist);
            await this.vault.save(therapist.getUuid(), masterKey);
        } catch (error: unknown) {
            this.logger.error('[AccountRestoreState] restore persistence failed', {
                error: error instanceof Error ? error.message : String(error),
            });
            throw new VaultRestoreException(
                VaultRestoreFailure.PersistenceFailed,
                'Restoring the master key failed to persist',
                error instanceof Error ? error : undefined,
            );
        }
    }

    private getLocalizedErrorOf(failure: VaultRestoreFailure): string {
        const ll = this.localization.getLL();
        if (failure === VaultRestoreFailure.NoVault) {
            return ll.restoreVault.errorNoVault();
        }
        if (failure === VaultRestoreFailure.InvalidCode) {
            return ll.restoreVault.errorInvalidCode();
        }

        return ll.restoreVault.errorGeneric();
    }

    private async runRestore(): Promise<void> {
        this.error.set(undefined);
        try {
            await this.restoreSession();
        } catch (error: unknown) {
            if (error instanceof VaultRestoreException) {
                this.error.set(this.getLocalizedErrorOf(error.failure));

                return;
            }
            throw error;
        }

        await this.openMainScreen();
    }
}

Container.register(AccountRestoreState, () => {
    const logger = Container.get(AppLogger);
    const repository = Container.get(TherapistRepository);
    const forge = Container.get(TherapistAccount);
    const vault = Container.get(MasterKeyVault);
    const appStartup = Container.get(AppStartup);
    const router = Container.get(AppRouter);
    const localization = Container.get(Localization);

    return new AccountRestoreState(logger, repository, forge, vault, appStartup, router, localization);
});
