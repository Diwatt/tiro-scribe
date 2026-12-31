import type { ObservableComputed } from '@legendapp/state';
import { computed, observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { DatabaseSurvivalProbe } from '@/Database/DatabaseSurvivalProbe';
import { ENTITY_CLASSES } from '@/Entity';
import { ErrorMessage } from '@/Exception';
import { RoutePath } from '@/Navigation';
import { DatabaseKeyCipher, type DatabaseKeyfileContent, DatabaseKeyfileStore, RecoveryCode } from '@/Security';
import { OnboardingSchema } from '@/ViewModel/Onboarding/OnboardingSchema';
import { AppStartup, StartupState } from '../AppStartup';
import { VaultRecoveryState } from '../Recovery/VaultRecoveryState';
import { KitRecoveryPresenter } from './KitRecoveryPresenter';
import { KitCodeResult } from './Value/KitCodeResult';
import type { KitCodeView } from './Value/KitCodeView';
import type { KitNewPasswordView } from './Value/KitNewPasswordView';
import { KitPasswordResult } from './Value/KitPasswordResult';

/** KitRecoveryState - reopens a locked vault with its recovery kit: checks the
 * code against the recovery slot, then replaces the forgotten password with
 * the same dbKey while keeping the recovery and biometry slots untouched. The
 * secrets never reach the logs and are cleared when the flow is left. */
export class KitRecoveryState {
    public readonly code$ = observable<string>('');
    public readonly codeResult$ = observable<KitCodeResult>(KitCodeResult.Idle);
    public readonly isCodeVerified$ = observable(false);
    public readonly password$ = observable<string>('');
    public readonly confirmation$ = observable<string>('');
    public readonly passwordResult$ = observable<KitPasswordResult>(KitPasswordResult.Idle);
    public readonly validationError$ = observable<string | null>(null);
    public readonly codeView$: ObservableComputed<KitCodeView>;
    public readonly newPasswordView$: ObservableComputed<KitNewPasswordView>;
    private dbKey: string | null = null;

    public constructor(
        private readonly logger: AppLogger,
        private readonly keyfile: DatabaseKeyfileStore,
        private readonly keyEncryption: DatabaseKeyCipher,
        private readonly appStartup: AppStartup,
        private readonly router: AppRouter,
        private readonly orphanVaultReset: VaultRecoveryState,
        private readonly presenter: KitRecoveryPresenter,
    ) {
        this.codeView$ = computed(() => this.presenter.getCodeView(this.code$.get(), this.codeResult$.get()));
        this.newPasswordView$ = computed(() =>
            this.presenter.getNewPasswordView(
                this.password$.get(),
                this.confirmation$.get(),
                this.passwordResult$.get(),
                this.validationError$.get(),
            ),
        );
    }

    /** Clears the typed code and its result, keeping a verified dbKey for the next step. */
    public clearCodeEntry(): void {
        this.code$.set('');
        this.codeResult$.set(KitCodeResult.Idle);
    }

    /** Returns to code entry from the missing-kit screen with a clean state. */
    public openCodeEntry(): void {
        this.reset();
        this.router.replace(RoutePath.KIT_CODE);
    }

    /** Opens the missing-kit screen without keeping the typed code in memory. */
    public openMissing(): void {
        this.reset();
        this.router.replace(RoutePath.KIT_MISSING);
    }

    /** RoutePath to the B3 vault-reset confirmation: only that screen owns the erase. */
    public openResetConfirmation(): void {
        this.reset();
        this.orphanVaultReset.proposeResetFromMissingKit();
        this.router.replace(RoutePath.RECOVERY);
    }

    /** Clears every secret held for the flow: code, passwords, results and dbKey. */
    public reset(): void {
        this.clearCodeEntry();
        this.isCodeVerified$.set(false);
        this.password$.set('');
        this.confirmation$.set('');
        this.passwordResult$.set(KitPasswordResult.Idle);
        this.validationError$.set(null);
        this.dbKey = null;
    }

    /** Returns to the master-password unlock screen with a clean state. */
    public retryPassword(): void {
        this.reset();
        this.router.replace(RoutePath.UNLOCK);
    }

    /** Validates the new password, re-encrypts its slot, writes the keyfile and opens the vault. */
    public async saveNewPassword(): Promise<void> {
        if (this.passwordResult$.get() === KitPasswordResult.Saving) {
            return;
        }
        const validationError = this.getPasswordValidationError();
        if (validationError !== null) {
            this.validationError$.set(validationError);
            return;
        }
        const dbKey = this.dbKey;
        if (dbKey === null) {
            this.router.replace(RoutePath.KIT_CODE);
            return;
        }
        this.validationError$.set(null);
        this.passwordResult$.set(KitPasswordResult.Saving);
        const content = await this.readKeyfile();
        if (content === null) {
            this.passwordResult$.set(KitPasswordResult.Failed);
            return;
        }
        const updated = this.reencryptPasswordSlot(content, dbKey);
        if (updated === null) {
            this.passwordResult$.set(KitPasswordResult.Failed);
            return;
        }
        try {
            await this.writeKeyfile(updated);
        } catch {
            this.passwordResult$.set(KitPasswordResult.Failed);
            return;
        }
        await this.openVault(dbKey);
    }

    public setCode(value: string): void {
        this.code$.set(value);
        if (this.codeResult$.get() === KitCodeResult.Refused) {
            this.codeResult$.set(KitCodeResult.Idle);
        }
    }

    public setConfirmation(value: string): void {
        this.confirmation$.set(value);
        this.validationError$.set(null);
    }

    public setPassword(value: string): void {
        this.password$.set(value);
        this.validationError$.set(null);
    }

    /** Checks the canonical code against the recovery slot then routes to the new-password step. */
    public async verifyCode(): Promise<void> {
        if (this.codeResult$.get() === KitCodeResult.Verifying) {
            return;
        }
        const rawCode = this.code$.get();
        if (!RecoveryCode.isValidCode(rawCode)) {
            return;
        }
        this.codeResult$.set(KitCodeResult.Verifying);
        const content = await this.readKeyfile();
        if (content === null) {
            this.codeResult$.set(KitCodeResult.Unreadable);
            return;
        }
        let dbKey: string | null;
        try {
            dbKey = this.keyEncryption.decryptWithRecoveryCode(content, RecoveryCode.canonicalize(rawCode));
        } catch (error: unknown) {
            this.logger.warn('[KitRecoveryState] code check failed', { message: ErrorMessage.describe(error) });
            this.codeResult$.set(KitCodeResult.Unreadable);
            return;
        }
        if (dbKey === null) {
            this.codeResult$.set(KitCodeResult.Refused);
            return;
        }
        this.dbKey = dbKey;
        this.isCodeVerified$.set(true);
        this.clearCodeEntry();
        this.router.replace(RoutePath.KIT_NEW_PASSWORD);
    }

    private getPasswordValidationError(): string | null {
        if (this.password$.get().length < OnboardingSchema.PASSWORD_MIN_LENGTH) {
            return this.presenter.getPasswordTooShortMessage();
        }
        if (this.password$.get() !== this.confirmation$.get()) {
            return this.presenter.getPasswordMismatchMessage();
        }

        return null;
    }

    /** Opens the database with the recovered dbKey and runs the startup; a failed
     * open falls back to the B3 recovery screen. */
    private async openVault(dbKey: string): Promise<void> {
        try {
            await Database.initialize({ entities: ENTITY_CLASSES, dbKey });
            await DatabaseSurvivalProbe.run(dbKey, this.logger);
            await this.appStartup.run();
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.logger.error('[KitRecoveryState] vault failed to open', { message });
            this.orphanVaultReset.markBootAsFailed(message);
            this.reset();
            this.router.replace(RoutePath.RECOVERY);
            return;
        }
        const state = this.appStartup.state$.get();
        const route = state === StartupState.Onboarding ? RoutePath.RECOVERY : AppStartup.routeFor(state);
        this.reset();
        if (route !== null) {
            this.router.replace(route);
        }
    }

    private async readKeyfile(): Promise<DatabaseKeyfileContent | null> {
        try {
            return await this.keyfile.read();
        } catch (error: unknown) {
            this.logger.error('[KitRecoveryState] keyfile unreadable', { message: ErrorMessage.describe(error) });

            return null;
        }
    }

    private reencryptPasswordSlot(content: DatabaseKeyfileContent, dbKey: string): DatabaseKeyfileContent | null {
        try {
            return this.keyEncryption.changePassword(content, dbKey, this.password$.get());
        } catch (error: unknown) {
            this.logger.error('[KitRecoveryState] password slot re-encryption failed', {
                message: ErrorMessage.describe(error),
            });

            return null;
        }
    }

    private async writeKeyfile(content: DatabaseKeyfileContent): Promise<void> {
        try {
            await this.keyfile.write(content);
        } catch (error: unknown) {
            this.logger.error('[KitRecoveryState] keyfile write failed', { message: ErrorMessage.describe(error) });
            throw error;
        }
    }
}

Container.register(
    KitRecoveryState,
    () =>
        new KitRecoveryState(
            Container.get(AppLogger),
            Container.get(DatabaseKeyfileStore),
            Container.get(DatabaseKeyCipher),
            Container.get(AppStartup),
            Container.get(AppRouter),
            Container.get(VaultRecoveryState),
            Container.get(KitRecoveryPresenter),
        ),
);
