import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import type { Therapist } from '@/Entity';
import { Localization } from '@/Localization';
import { RoutePath } from '@/Navigation';
import { TherapistRepository } from '@/Repository/TherapistRepository';
import {
    BiometricKeyVault,
    DatabaseKeyCipher,
    type DatabaseKeyfileContent,
    DatabaseKeyfileStore,
    RecoveryCode,
    RecoveryKitExporter,
} from '@/Security';
import { ActivityStatus } from '@/Entity';
import { ActivityBarState } from '@/ViewModel/Activity/ActivityBarState';
import { AppStartup } from '@/ViewModel/Start/AppStartup';
import { AbstractStepState } from './AbstractStepState';
import type { PendingPasswordProvider } from './PendingPasswordProvider';
import type { PendingTherapistProvider } from './PendingTherapistProvider';
import { ErrorMessage } from '@/Exception';

export class RecoveryKitStepState extends AbstractStepState {
    public readonly isBiometryRequested$ = observable(false);
    public readonly recoveryCode$ = observable<string>('');
    private pendingTherapistProvider: PendingTherapistProvider | null = null;
    private pendingPasswordProvider: PendingPasswordProvider | null = null;

    public constructor(
        logger: AppLogger,
        private readonly recoveryKit: RecoveryKitExporter,
        private readonly keyfile: DatabaseKeyfileStore,
        private readonly keyEncryption: DatabaseKeyCipher,
        private readonly biometricKeyVault: BiometricKeyVault,
        private readonly globalActivityStatus: ActivityBarState,
        private readonly localization: Localization,
        private readonly appStartup: AppStartup,
    ) {
        super(logger);
    }

    public setPendingTherapistProvider(provider: PendingTherapistProvider): void {
        this.pendingTherapistProvider = provider;
    }

    public setPendingPasswordProvider(provider: PendingPasswordProvider): void {
        this.pendingPasswordProvider = provider;
    }

    /** The kit code split into its display blocks. */
    public getCodeGroups(): readonly string[] {
        return RecoveryCode.getGroups(this.recoveryCode$.get());
    }

    public toggleBiometryRequested(): void {
        this.isBiometryRequested$.set(!this.isBiometryRequested$.get());
    }

    public async copyRecoveryCodeToClipboard(): Promise<void> {
        const code = this.recoveryCode$.get();
        if (!code) {
            return;
        }

        await this.recoveryKit.copyToClipboard(code);
    }

    public async generateAndShareRecoveryKit(): Promise<void> {
        const code = this.recoveryCode$.get();
        const ll = this.localization.getLL();
        this.error$.set(undefined);
        this.globalActivityStatus.setStatus(ActivityStatus.Pending, ll.recoveryKit.generatingPdf());
        if (!code) {
            this.error$.set(ll.onboarding.errorNoRecoveryCode());
            this.globalActivityStatus.reset();
            return;
        }

        try {
            const uri = await this.recoveryKit.generatePdf(code);
            await this.recoveryKit.share(uri);
            this.globalActivityStatus.setStatus(ActivityStatus.Success, ll.recoveryKit.saved());
            this.logger.debug('[RecoveryKitStepState] generateAndShareRecoveryKit success');
            this.globalActivityStatus.reset();
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : ll.recoveryKit.errorGeneric();
            this.logger.error('[RecoveryKitStepState] generateAndShareRecoveryKit failed', { error, message });
            this.error$.set(message);
            this.globalActivityStatus.setStatus(ActivityStatus.Error, message);
        }
    }

    public async finalize(recoveryCodeSaveConfirmed: boolean): Promise<void> {
        const ll = this.localization.getLL();
        this.error$.set(undefined);
        if (!recoveryCodeSaveConfirmed) {
            this.error$.set(ll.onboarding.errorConfirmSaveCode());
            return;
        }

        const therapist = this.pendingTherapistProvider?.getPendingTherapist();
        if (!therapist) {
            this.error$.set(ll.onboarding.errorEncounterLost());
            return;
        }

        const password = this.pendingPasswordProvider?.getPendingPassword();
        if (password == null) {
            this.error$.set(ll.onboarding.errorEncounterLost());
            return;
        }

        const content = await this.prepareKeyfileContent(therapist, password);
        if (content === null) {
            return;
        }

        if (!(await this.writeKeyfile(content))) {
            return;
        }

        if (!(await this.persistTherapistAndStartApp(therapist))) {
            return;
        }

        this.logger.debug('[RecoveryKitStepState] finalize success');
        this.navigateToMain();
    }

    public reset(): void {
        super.reset();
        this.isBiometryRequested$.set(false);
        this.recoveryCode$.set('');
        this.globalActivityStatus.reset();
    }

    /** Wraps the dbKey under a fresh hardware-gated key after the biometric prompt and adds
     * the slot to the keyfile content; a failure deletes the orphaned hardware key. */
    private async enrollBiometry(content: DatabaseKeyfileContent, dbKey: string): Promise<DatabaseKeyfileContent> {
        const alias = this.keyEncryption.createBiometryAlias();
        await this.biometricKeyVault.createWrappingKey(alias);
        try {
            const ll = this.localization.getLL();
            const encrypted = await this.biometricKeyVault.wrap(
                alias,
                dbKey,
                ll.unlockVault.biometryTitle(),
                ll.unlockVault.biometryCancel(),
            );
            return this.keyEncryption.withBiometrySlot(content, alias, encrypted);
        } catch (error: unknown) {
            await this.biometricKeyVault.delete(alias);
            throw error;
        }
    }

    // Imperative navigation from state layer (explicitly requested); a navigation
    // failure never propagates into the state flow.
    private navigateToMain(): void {
        try {
            Container.get(AppRouter).replace(RoutePath.HOME);
        } catch (navError) {
            this.logger.debug('[RecoveryKitStepState] navigation to /main failed', { navError });
        }
    }

    // ast-grep-ignore: boolean-method-prefix — a command reporting whether the therapist persisted, not a predicate
    private async persistTherapistAndStartApp(therapist: Therapist): Promise<boolean> {
        try {
            await Container.get(TherapistRepository).persist(therapist);

            // Ensure startup orchestration completes before attempting navigation.
            // Awaiting helps guarantee the AppStartup's state flips to Ready.
            await this.appStartup.run();
            return true;
        } catch (error: unknown) {
            this.logger.debug('[RecoveryKitStepState] finalize persist failed', {
                error: ErrorMessage.describe(error),
            });
            this.error$.set(
                error instanceof Error ? error.message : this.localization.getLL().onboarding.errorSaveAccount(),
            );
            return false;
        }
    }

    // The keyfile must exist before the vault is considered created: without it
    // the next boot cannot decrypt the database (cf. docs/AUTH_GATED_BOOT.md).
    private async prepareKeyfileContent(
        therapist: Therapist,
        password: string,
    ): Promise<DatabaseKeyfileContent | null> {
        let dbKey: string;
        let content: DatabaseKeyfileContent;
        try {
            dbKey = Database.getDatabaseKey();
            content = this.keyEncryption.create({
                dbKey,
                password,
                recoveryCode: this.recoveryCode$.get(),
                therapistUuid: therapist.getUuid(),
            });
        } catch (error: unknown) {
            this.logger.error('[RecoveryKitStepState] keyfile write failed', {
                error: ErrorMessage.describe(error),
            });
            this.error$.set(this.localization.getLL().onboarding.errorSaveAccount());
            return null;
        }

        if (!this.isBiometryRequested$.get()) {
            return content;
        }

        try {
            return await this.enrollBiometry(content, dbKey);
        } catch (error: unknown) {
            // Biometry is optional: a failed enrollment (prompt refused, no hardware)
            // must never block the vault creation; it can be enabled later in Settings.
            this.logger.warn('[RecoveryKitStepState] biometry enrollment failed, continuing without it', {
                message: ErrorMessage.describe(error),
            });
            return content;
        }
    }

    // ast-grep-ignore: boolean-method-prefix — a command reporting whether the keyfile was written, not a predicate
    private async writeKeyfile(content: DatabaseKeyfileContent): Promise<boolean> {
        try {
            await this.keyfile.write(content);
            return true;
        } catch (error: unknown) {
            this.logger.error('[RecoveryKitStepState] keyfile write failed', {
                error: ErrorMessage.describe(error),
            });
            this.error$.set(this.localization.getLL().onboarding.errorSaveAccount());
            return false;
        }
    }
}

// DI registration for recovery substate
Container.register(RecoveryKitStepState, () => {
    const logger = Container.get(AppLogger);
    const recoveryKit = Container.get(RecoveryKitExporter);
    const keyfile = Container.get(DatabaseKeyfileStore);
    const keyEncryption = Container.get(DatabaseKeyCipher);
    const biometricKeyVault = Container.get(BiometricKeyVault);
    const globalActivityStatus = Container.get(ActivityBarState);
    const localization = Container.get(Localization);
    const appStartup = Container.get(AppStartup);

    return new RecoveryKitStepState(
        logger,
        recoveryKit,
        keyfile,
        keyEncryption,
        biometricKeyVault,
        globalActivityStatus,
        localization,
        appStartup,
    );
});
