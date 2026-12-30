import type { ObservableComputed } from '@legendapp/state';
import { computed, observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { DatabaseSurvivalProbe } from '@/Database/DatabaseSurvivalProbe';
import { ENTITY_CLASSES } from '@/Entity';
import { ErrorMessage } from '@/Exception';
import { type Route, Routes } from '@/Navigation';
import {
    BiometricKeyVault,
    Cryptography,
    DatabaseKeyCipher,
    type DatabaseKeyfileContent,
    DatabaseKeyfileStore,
} from '@/Security';
import { AbstractState } from '@/ViewModel/Onboarding/AbstractState';
import { AppStartup, StartupState } from '../AppStartup';
import { OrphanVaultResetState } from '../Recovery/OrphanVaultResetState';
import { UnlockPresenter } from './UnlockPresenter';
import type { UnlockView } from './Value/UnlockView';

/**
 * UnlockState – Auth-gated boot ViewModel: decrypts the database key from the
 * keyfile with the master password, then opens the database and routes. A
 * wrong password leaves the error set and the app locked; a vault that fails
 * to open (corrupt database, schema, unexpected) is never silent either - the
 * error is classified, shown, and the explicit recovery route is offered
 * (cf. docs/AUTH_GATED_BOOT.md).
 */
export class UnlockState extends AbstractState {
    public readonly password$ = observable<string>('');
    /** Whether the explicit vault-reset route is offered: set only when the
     * vault itself failed to open, never on a wrong password. */
    public readonly isRecoveryOffered$ = observable(false);
    /** The raw failure message, carried to the recovery screen when the user
     * chooses the reset route. Never holds the password. */
    public readonly technicalMessage$ = observable('');
    /** Route to replace to after a successful unlock instead of the startup
     * route: the dev console deep link sets it on a locked vault (a cold
     * deep link skips the boot gate). Consumed once, never leaks to a later
     * unlock. */
    public readonly postUnlockRoute$ = observable<Route | null>(null);
    /** Whether the keyfile carries a biometry slot: the screen offers the
     * biometric prompt whenever this is true and auto-triggers it once. */
    public readonly hasBiometricSlot$ = observable(false);
    /** Whether the unlock screen shows the master password field behind its link. */
    public readonly isPasswordRevealed$ = observable(false);
    public readonly view$: ObservableComputed<UnlockView>;

    public constructor(
        logger: AppLogger,
        private readonly keyfile: DatabaseKeyfileStore,
        private readonly keyEncryption: DatabaseKeyCipher,
        private readonly appStartup: AppStartup,
        private readonly router: AppRouter,
        private readonly presenter: UnlockPresenter,
        private readonly vaultRecovery: OrphanVaultResetState,
        private readonly biometricKeyVault: BiometricKeyVault,
    ) {
        super(logger);
        this.view$ = computed(() =>
            this.presenter.getView(
                this.hasBiometricSlot$.get(),
                this.isPasswordRevealed$.get(),
                this.password$.get(),
                this.error$.get() ?? null,
                this.isRecoveryOffered$.get(),
                this.isBusy$.get(),
            ),
        );
    }

    public async unlock(): Promise<void> {
        try {
            await this.runAsyncAction(() => this.runUnlockSequence());
        } catch (error: unknown) {
            // last resort: an error escaping the sequence is still shown with the
            // recovery route - the lock never stays silent on a rejected promise
            this.reportVaultFailure(error, '[UnlockState] unlock sequence failed');
        }
    }

    /** Reads the keyfile's biometry slot presence for the unlock screen; any
     * read failure just means "no biometric offer", never a blocked unlock. */
    public async refreshBiometricSlot(): Promise<void> {
        try {
            const hasBiometricSlot =
                (await this.keyfile.exists()) && (await this.keyfile.read()).slots.biometry !== undefined;
            this.hasBiometricSlot$.set(hasBiometricSlot);
        } catch (error: unknown) {
            this.logger.debug('[UnlockState] biometric slot refresh failed', { message: ErrorMessage.describe(error) });
            this.hasBiometricSlot$.set(false);
        }
    }

    /** Unlocks through the keyfile's biometry slot (hardware prompt → wrapping key → dbKey).
     * A user cancellation falls back silently to the password field; an invalidated
     * or rejected slot surfaces a brief notice and leaves the password path untouched. */
    public async unlockWithBiometry(): Promise<void> {
        try {
            await this.runAsyncAction(() => this.runBiometricUnlockSequence());
        } catch (error: unknown) {
            this.reportVaultFailure(error, '[UnlockState] biometric unlock sequence failed');
        }
    }

    /** The unlock screen entry point: refreshes the slot presence and, when
     * enrolled, attempts the biometric unlock. Never prompts without a slot. */
    public async unlockWithBiometryIfAvailable(): Promise<void> {
        await this.refreshBiometricSlot();
        if (this.hasBiometricSlot$.get()) {
            await this.unlockWithBiometry();
        }
    }

    /** Opens the recovery-kit path from the password field, clearing the typed
     * master password and any stale failure from the unlock state. */
    public openForgotPassword(): void {
        this.password$.set('');
        this.clearFailure();
        this.technicalMessage$.set('');
        this.postUnlockRoute$.set(null);
        this.router.open(Routes.KIT_CODE);
    }

    /** The explicit recovery route after a technical vault failure: the raw
     * failure detail travels to the recovery screen (the password never
     * travels), the unlock screen stays available for a plain retry. */
    public openVaultRecovery(): void {
        this.postUnlockRoute$.set(null);
        this.vaultRecovery.markBootAsFailed(this.technicalMessage$.get());
        this.router.replace(Routes.RECOVERY);
    }

    /** Reveals the master password field from the biometric-first unlock screen. */
    public revealPassword(): void {
        this.isPasswordRevealed$.set(true);
    }

    public setPassword(password: string): void {
        this.password$.set(password);
    }

    public reset(): void {
        super.reset();
        this.password$.set('');
        this.isRecoveryOffered$.set(false);
        this.technicalMessage$.set('');
        this.postUnlockRoute$.set(null);
        this.hasBiometricSlot$.set(false);
        this.isPasswordRevealed$.set(false);
    }

    /** The unlock sequence: every failure mode is caught, classified and shown
     * on the screen - the sequence never rejects and never leaves the lock
     * silent. A step whose failure is already displayed just ends the
     * sequence. */
    private async runUnlockSequence(): Promise<void> {
        this.clearFailure();

        const content = await this.readKeyfile();
        if (content === null) {
            return;
        }

        const dbKey = this.decryptKey(content);
        if (dbKey === null) {
            this.error$.set(this.presenter.getWrongPasswordMessage());

            return;
        }

        await this.openVault(dbKey);
        if (this.isRecoveryOffered$.get()) {
            return;
        }

        this.routeAfterUnlock();
    }

    /** The biometric sequence: cancellation falls back silently to the password field. */
    private async runBiometricUnlockSequence(): Promise<void> {
        this.clearFailure();
        const content = await this.readKeyfile();
        if (content === null) {
            return;
        }
        const slot = content.slots.biometry;
        if (slot === undefined) {
            this.hasBiometricSlot$.set(false);

            return;
        }
        let dbKey: string;
        try {
            dbKey = await this.biometricKeyVault.decrypt(
                slot.alias,
                slot.encrypted,
                this.presenter.getBiometryTitle(),
                this.presenter.getBiometryCancelLabel(),
            );
        } catch (error: unknown) {
            if (UnlockState.isBiometricCancellation(error)) {
                this.logger.debug('[UnlockState] biometric prompt cancelled');

                return;
            }
            this.logger.warn('[UnlockState] biometric unwrap failed', { message: ErrorMessage.describe(error) });
            this.error$.set(this.presenter.getBiometryUnavailableMessage());

            return;
        }
        if (dbKey.length === 0) {
            this.error$.set(this.presenter.getBiometryUnavailableMessage());

            return;
        }
        await this.openVault(dbKey);
        if (this.isRecoveryOffered$.get()) {
            return;
        }
        this.routeAfterUnlock();
    }

    private clearFailure(): void {
        this.error$.set(undefined);
        this.isRecoveryOffered$.set(false);
    }

    /** The keyfile content, or null when reading failed (the reason is
     * already shown). */
    private async readKeyfile(): Promise<DatabaseKeyfileContent | null> {
        try {
            return await this.keyfile.read();
        } catch (error: unknown) {
            this.logger.error('[UnlockState] keyfile unreadable', {
                error: ErrorMessage.describe(error),
            });
            this.error$.set(this.presenter.getKeyfileUnreadableMessage());

            return null;
        }
    }

    /** The dbKey under the typed password, or null on a rejected password. A
     * GCM tag failure thrown by the cipher (instead of the documented null) is
     * still a wrong password: the raw crypto wording never reaches the screen. */
    private decryptKey(content: DatabaseKeyfileContent): string | null {
        try {
            return this.keyEncryption.decryptWithPassword(content, this.password$.get());
        } catch (error: unknown) {
            if (Cryptography.isAuthenticationFailure(error)) {
                this.logger.warn('[UnlockState] keyfile slot rejected the password');

                return null;
            }
            throw error;
        }
    }

    /** Opens the database and runs the startup. On failure the reason is
     * classified and shown, and isRecoveryOffered flags the sequence to stop. */
    private async openVault(dbKey: string): Promise<void> {
        try {
            await Database.initialize({ entities: ENTITY_CLASSES, dbKey });
            await DatabaseSurvivalProbe.run(dbKey, this.logger);
            await this.appStartup.run();
        } catch (error: unknown) {
            this.reportVaultFailure(error, '[UnlockState] vault failed to open');
        }
    }

    /** The one failure display: the i18n reason, the technical detail for the
     * recovery screen, and the explicit recovery offer. */
    private reportVaultFailure(error: unknown, logMessage: string): void {
        const message = ErrorMessage.describe(error);
        this.logger.error(logMessage, {
            message,
            stack: error instanceof Error ? error.stack : undefined,
        });
        this.technicalMessage$.set(message);
        this.error$.set(this.presenter.getVaultUnavailableMessage());
        this.isRecoveryOffered$.set(true);
    }

    /** True when the OS prompt was dismissed by the user (never a vault error). */
    private static isBiometricCancellation(error: unknown): boolean {
        return ErrorMessage.describe(error).toLowerCase().includes('cancel');
    }

    /** The post-unlock route follows the startup state; Onboarding after an
     * unlock means an existing vault opened without its therapist - an
     * inconsistent vault goes to /recovery, never to a second onboarding.
     * A requested route (dev console deep link) wins and is consumed once:
     * the dev console owns its handling of every startup state. */
    private routeAfterUnlock(): void {
        const requestedRoute = this.postUnlockRoute$.get();
        if (requestedRoute !== null) {
            this.postUnlockRoute$.set(null);
            this.router.replace(requestedRoute);
            return;
        }

        const state = this.appStartup.stateObservable.get();
        const route = state === StartupState.Onboarding ? Routes.RECOVERY : AppStartup.routeFor(state);
        if (route !== null) {
            this.router.replace(route);
        }
    }
}

Container.register(UnlockState, () => {
    const logger = Container.get(AppLogger);
    const keyfile = Container.get(DatabaseKeyfileStore);
    const keyEncryption = Container.get(DatabaseKeyCipher);
    const appStartup = Container.get(AppStartup);
    const router = Container.get(AppRouter);

    return new UnlockState(
        logger,
        keyfile,
        keyEncryption,
        appStartup,
        router,
        Container.get(UnlockPresenter),
        Container.get(OrphanVaultResetState),
        Container.get(BiometricKeyVault),
    );
});
