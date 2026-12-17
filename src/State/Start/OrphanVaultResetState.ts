/**
 * OrphanVaultResetState – Explicit recovery path for an orphaned vault (database
 * without keyfile or the reverse, e.g. setup killed mid-onboarding): after the
 * user's explicit confirmation, deletes the orphaned files, re-creates a fresh
 * vault and routes to onboarding. Replaces what used to be an uncaught boot
 * exception (cf. docs/AUTH_GATED_BOOT.md).
 */

import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { AbstractState } from '@/State/Onboarding/AbstractState';
import { AppStartup, StartupState } from './AppStartup';
import { VaultFileState, VaultLifecycle } from './VaultLifecycle';

export class OrphanVaultResetState extends AbstractState {
    private static readonly ORPHAN_DETAILS: Record<
        VaultFileState.SetupInterrupted | VaultFileState.KeyfileOrphan,
        string
    > = {
        [VaultFileState.SetupInterrupted]: 'setup interrupted: the database exists without its keyfile',
        [VaultFileState.KeyfileOrphan]: 'keyfile orphan: the keyfile exists without its database',
    };

    /** Raw failure detail carried from the gate: a boot failure message or the
     * classified orphan state, shown on the recovery screen. */
    public readonly detail = observable<string>('');

    /** Two-step reset: the screen proposes, the user confirms, only then the vault is wiped. */
    public readonly isAwaitingResetConfirmation = observable(false);

    public constructor(
        logger: AppLogger,
        private readonly vaultLifecycle: VaultLifecycle,
        private readonly getStartup: () => AppStartup,
        private readonly router: AppRouter,
        private readonly localization: Localization,
    ) {
        super(logger);
    }

    public markBootAsFailed(detail: string): void {
        this.detail.set(detail);
    }

    /** Names the classified orphan the boot met; the unlock-failure path
        carries its own detail through markBootAsFailed. */
    public markOrphanState(state: VaultFileState.SetupInterrupted | VaultFileState.KeyfileOrphan): void {
        this.detail.set(OrphanVaultResetState.ORPHAN_DETAILS[state]);
        this.logger.debug('[OrphanVaultResetState] orphan state classified', { orphan: state });
    }

    /** Arms the destructive confirmation shown by the screen. */
    public proposeReset(): void {
        this.isAwaitingResetConfirmation.set(true);
    }

    public cancelReset(): void {
        this.isAwaitingResetConfirmation.set(false);
    }

    /** Wipes the vault files and re-creates a fresh vault. Call only after the
        user confirmed the destruction (cf. proposeReset). */
    public async resetVault(): Promise<void> {
        await this.runAsyncAction(async () => {
            this.isAwaitingResetConfirmation.set(false);
            this.error.set(undefined);
            const ll = this.localization.getLL();

            try {
                await this.vaultLifecycle.resetVaultFiles();
                await this.vaultLifecycle.createVault();
            } catch (error: unknown) {
                const message = error instanceof Error ? error.message : String(error);
                this.logger.error('[OrphanVaultResetState] reset failed', { message, errorDetails: error instanceof Error ? error.stack : undefined });
                this.error.set(ll.vaultRecovery.errorReset());

                return;
            }

            const startup = this.getStartup();
            await startup.run();
            const state = startup.stateObservable.get();
            // A fresh vault never holds a session, so this lands on /onboarding;
            // /main is only defensive (device rejected after the files were wiped).
            this.router.replace(state === StartupState.Onboarding ? '/onboarding' : '/main');
        });
    }

    public reset(): void {
        super.reset();
        this.detail.set('');
        this.isAwaitingResetConfirmation.set(false);
    }
}

Container.register(OrphanVaultResetState, () => {
    const logger = Container.get(AppLogger);

    return new OrphanVaultResetState(
        logger,
        Container.get(VaultLifecycle),
        // lazy: AppStartup holds this state, so the instance resolves only at
        // the reset call (a factory-time get would cycle the Container)
        () => Container.get(AppStartup),
        Container.get(AppRouter),
        Container.get(Localization),
    );
});
