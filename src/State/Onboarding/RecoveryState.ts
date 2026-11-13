import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { Therapist } from '@/Entity/Therapist';
import { Localization } from '@/Localization';
import { DatabaseKeyEncryption, DatabaseKeyfile, RecoveryKit } from '@/Security';
import { ActivityStatus, GlobalActivityStatus } from '@/State/GlobalActivityStatus';
import { StartupOrchestrator } from '@/State/StartupOrchestrator';
import { AbstractState } from './AbstractState';
import type { PendingPasswordProvider, PendingTherapistProvider } from './Types';

export class RecoveryState extends AbstractState {
    public readonly recoveryCode = observable<string>('');
    private pendingTherapistProvider: PendingTherapistProvider | null = null;
    private pendingPasswordProvider: PendingPasswordProvider | null = null;

    public constructor(
        logger: AppLogger,
        private readonly recoveryKit: RecoveryKit,
        private readonly keyfile: DatabaseKeyfile,
        private readonly keyEncryption: DatabaseKeyEncryption,
        private readonly globalActivityStatus: GlobalActivityStatus,
        private readonly localization: Localization,
        private readonly startupOrchestrator: StartupOrchestrator,
    ) {
        super(logger);
    }

    public setPendingTherapistProvider(provider: PendingTherapistProvider): void {
        this.pendingTherapistProvider = provider;
    }

    public setPendingPasswordProvider(provider: PendingPasswordProvider): void {
        this.pendingPasswordProvider = provider;
    }

    public async copyRecoveryCodeToClipboard(): Promise<void> {
        const code = this.recoveryCode.get();
        if (!code) {
            return;
        }

        await this.recoveryKit.copyToClipboard(code);
    }

    public async generateAndShareRecoveryKit(): Promise<void> {
        const code = this.recoveryCode.get();
        const ll = this.localization.getLL();
        this.error.set(undefined);
        this.globalActivityStatus.setStatus(ActivityStatus.Pending, ll.recoveryKit.generatingPdf());
        if (!code) {
            this.error.set(ll.onboarding.errorNoRecoveryCode());
            this.globalActivityStatus.reset();
            return;
        }

        try {
            const uri = await this.recoveryKit.generatePdf(code);
            await this.recoveryKit.share(uri);
            this.globalActivityStatus.setStatus(ActivityStatus.Success, ll.recoveryKit.saved());
            this.logger.debug('[RecoveryState] generateAndShareRecoveryKit success');
            this.globalActivityStatus.reset();
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : ll.recoveryKit.errorGeneric();
            this.logger.error('[RecoveryState] generateAndShareRecoveryKit failed', { error, message });
            this.error.set(message);
            this.globalActivityStatus.setStatus(ActivityStatus.Error, message);
        }
    }

    public async finalize(recoveryCodeSaveConfirmed: boolean): Promise<void> {
        const ll = this.localization.getLL();
        this.error.set(undefined);
        if (!recoveryCodeSaveConfirmed) {
            this.error.set(ll.onboarding.errorConfirmSaveCode());
            return;
        }

        const therapist = this.pendingTherapistProvider?.getPendingTherapist();
        if (!therapist) {
            this.error.set(ll.onboarding.errorEncounterLost());
            return;
        }

        const password = this.pendingPasswordProvider?.getPendingPassword();
        if (password == null) {
            this.error.set(ll.onboarding.errorEncounterLost());
            return;
        }

        // The keyfile must exist before the vault is considered created: without it
        // the next boot cannot decrypt the database (cf. docs/AUTH_GATED_BOOT.md).
        let dbKey: string;
        try {
            dbKey = Database.getDatabaseKey();
            await this.keyfile.write(
                this.keyEncryption.create({
                    dbKey,
                    password,
                    recoveryCode: this.recoveryCode.get(),
                    therapistUuid: therapist.getUuid(),
                }),
            );
        } catch (error: unknown) {
            this.logger.error('[RecoveryState] keyfile write failed', {
                error: error instanceof Error ? error.message : String(error),
            });
            this.error.set(ll.onboarding.errorSaveAccount());
            return;
        }

        try {
            await Database.getEntityManager().getRepository(Therapist).persist(therapist);

            // Ensure startup orchestration completes before attempting navigation.
            // Awaiting helps guarantee the StartupOrchestrator's state flips to Ready.
            await this.startupOrchestrator.run();

            this.logger.debug('[RecoveryState] finalize success');

            // Imperative navigation from state layer (explicitly requested).
            // Wrap in try/catch to avoid throwing from navigation into the state flow.
            try {
                Container.get(AppRouter).replace('/main');
            } catch (navError) {
                this.logger.debug('[RecoveryState] navigation to /main failed', { navError });
            }
        } catch (error: unknown) {
            this.logger.debug('[RecoveryState] finalize persist failed', {
                error: error instanceof Error ? error.message : String(error),
            });
            this.error.set(error instanceof Error ? error.message : ll.onboarding.errorSaveAccount());
        }
    }

    public reset(): void {
        super.reset();
        this.recoveryCode.set('');
        this.globalActivityStatus.reset();
    }
}

// DI registration for recovery substate
Container.register(RecoveryState, () => {
    const logger = Container.get(AppLogger);
    const recoveryKit = new RecoveryKit(logger);
    const keyfile = Container.get(DatabaseKeyfile);
    const keyEncryption = Container.get(DatabaseKeyEncryption);
    const globalActivityStatus = Container.get(GlobalActivityStatus);
    const localization = Container.get(Localization);
    const startupOrchestrator = Container.get(StartupOrchestrator);

    return new RecoveryState(
        logger,
        recoveryKit,
        keyfile,
        keyEncryption,
        globalActivityStatus,
        localization,
        startupOrchestrator,
    );
});
