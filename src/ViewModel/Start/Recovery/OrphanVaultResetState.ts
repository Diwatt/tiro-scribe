import type { ObservableComputed } from '@legendapp/state';
import { computed, observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { Routes } from '@/Navigation';
import { AbstractState } from '@/ViewModel/Onboarding/AbstractState';
import { AppStartup, StartupState } from '../AppStartup';
import { VaultFileState, VaultLifecycle } from '../VaultLifecycle';
import { VaultRecoveryCause } from './Value/VaultRecoveryCause';
import type { VaultRecoveryView } from './Value/VaultRecoveryView';
import { VaultRecoveryPresenter } from './VaultRecoveryPresenter';

/**
 * OrphanVaultResetState – Explicit recovery path for an orphaned vault (database
 * without keyfile or the reverse, e.g. setup killed mid-onboarding): after the
 * user's explicit confirmation, deletes the orphaned files, re-creates a fresh
 * vault and routes to onboarding. Replaces what used to be an uncaught boot
 * exception (cf. docs/AUTH_GATED_BOOT.md).
 */
export class OrphanVaultResetState extends AbstractState {
    private static readonly ORPHAN_DETAILS: Record<
        VaultFileState.SetupInterrupted | VaultFileState.KeyfileOrphan,
        string
    > = {
        [VaultFileState.SetupInterrupted]: 'setup interrupted: the database exists without its keyfile',
        [VaultFileState.KeyfileOrphan]: 'keyfile orphan: the keyfile exists without its database',
    };

    /** Why the screen is shown; the technical detail stays in the logs only. */
    public readonly cause$ = observable<VaultRecoveryCause | null>(null);

    /** Two-step reset: the screen proposes, the user confirms, only then the vault is wiped. */
    public readonly isAwaitingResetConfirmation$ = observable(false);
    public readonly view$: ObservableComputed<VaultRecoveryView>;

    public constructor(
        logger: AppLogger,
        private readonly vaultLifecycle: VaultLifecycle,
        private readonly getStartup: () => AppStartup,
        private readonly router: AppRouter,
        private readonly presenter: VaultRecoveryPresenter,
    ) {
        super(logger);
        this.view$ = computed(() =>
            this.presenter.getView(
                this.cause$.get(),
                this.isAwaitingResetConfirmation$.get(),
                this.isBusy$.get(),
                this.error$.get(),
            ),
        );
    }

    /** A complete vault failed to boot or to unlock: the screen offers a retry
        first, the technical message stays in the logs. */
    public markBootAsFailed(detail: string): void {
        this.cause$.set(VaultRecoveryCause.WontOpen);
        this.logger.warn('[OrphanVaultResetState] vault failed to open', { detail });
    }

    /** Names the classified orphan the boot met; the unlock-failure path
        carries its own detail through markBootAsFailed. */
    public markOrphanState(state: VaultFileState.SetupInterrupted | VaultFileState.KeyfileOrphan): void {
        this.cause$.set(VaultRecoveryCause.InterruptedSetup);
        this.logger.debug('[OrphanVaultResetState] orphan state classified', {
            orphan: state,
            detail: OrphanVaultResetState.ORPHAN_DETAILS[state],
        });
    }

    /** Retries the boot: a healthy vault lands on its unlock screen, a still
        broken one keeps the recovery screen with the same cause. */
    public async retry(): Promise<void> {
        await this.runAsyncAction(async () => {
            this.error$.set(undefined);
            const startup = this.getStartup();
            await startup.start();
            const state = startup.stateObservable.get();
            if (state === StartupState.Recovery) {
                return;
            }
            const route = AppStartup.routeFor(state);
            if (route !== null) {
                this.router.replace(route);
            }
        });
    }

    /** Opens the B3 reset confirmation from the missing-kit screen: the vault
     * itself is intact, only the confirmation owns the erase. */
    public proposeResetFromMissingKit(): void {
        this.cause$.set(VaultRecoveryCause.WontOpen);
        this.isAwaitingResetConfirmation$.set(true);
        this.logger.debug('[OrphanVaultResetState] reset proposed from the missing kit');
    }

    /** Arms the destructive confirmation shown by the screen. */
    public proposeReset(): void {
        this.isAwaitingResetConfirmation$.set(true);
    }

    public cancelReset(): void {
        this.isAwaitingResetConfirmation$.set(false);
    }

    /** Wipes the vault files and re-creates a fresh vault. Call only after the
        user confirmed the destruction (cf. proposeReset). */
    public async resetVault(): Promise<void> {
        await this.runAsyncAction(async () => {
            this.isAwaitingResetConfirmation$.set(false);
            this.error$.set(undefined);

            try {
                await this.vaultLifecycle.resetVaultFiles();
                await this.vaultLifecycle.createVault();
            } catch (error: unknown) {
                const message = ErrorMessage.describe(error);
                this.logger.error('[OrphanVaultResetState] reset failed', {
                    message,
                    errorDetails: error instanceof Error ? error.stack : undefined,
                });
                this.error$.set(this.presenter.getResetFailedMessage());

                return;
            }

            const startup = this.getStartup();
            await startup.run();
            const state = startup.stateObservable.get();
            // A fresh vault never holds a session, so this lands on onboarding;
            // home is only defensive (device rejected after the files were wiped).
            if (state === StartupState.Onboarding) {
                this.router.replace(Routes.ONBOARDING);

                return;
            }
            this.router.replace(Routes.HOME);
        });
    }

    public reset(): void {
        super.reset();
        this.cause$.set(null);
        this.isAwaitingResetConfirmation$.set(false);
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
        Container.get(VaultRecoveryPresenter),
    );
});
