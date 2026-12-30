import type { Observable, ObservableComputed } from '@legendapp/state';
import { computed, observable } from '@legendapp/state';
import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { TranscriptionTiming } from '@/Entity/Value/TranscriptionTiming';
import { ErrorMessage } from '@/Exception';
import { Localization } from '@/Localization';
import { Routes } from '@/Navigation';
import { ProcessingProfile } from '@/Pipeline/Orchestration/Value/ProcessingProfile';
import { QueueItemRepository, TherapistRepository } from '@/Repository';
import { BiometricKeyVault, DatabaseKeyCipher, DatabaseKeyfileStore } from '@/Security';
import type { StorageFootprint } from '@/Service/StorageFootprint';
import { StorageFootprintReader } from '@/Service/StorageFootprintReader';
import { SettingsPresenter } from './SettingsPresenter';
import { LoadedSettingsProfile } from './Value/LoadedSettingsProfile';
import type { SettingsHomeView } from './Value/SettingsHomeView';
import type { SettingsProfileView } from './Value/SettingsProfileView';
import { LoadedSettings } from './Value/LoadedSettings';
import type { SettingsSecurityView } from './Value/SettingsSecurityView';
import type { SettingsStorageView } from './Value/SettingsStorageView';

/**
 * SettingsState - the settings tab and its pages, read from the device: the
 * therapist row (identity, working language), the vault keyfile (unlock
 * methods) and the disk footprint. Each source loads on its own, so one
 * unreadable source never blanks the others.
 */
export class SettingsState {
    public static readonly ABOUT_TAPS_TO_DEV_CONSOLE = 5;

    public readonly profile$: Observable<LoadedSettingsProfile | null> = observable<LoadedSettingsProfile | null>(null);
    public readonly isSecurityRead$: Observable<boolean> = observable(false);
    public readonly isBiometricOn$: Observable<boolean> = observable(false);
    public readonly hasSecurityError$: Observable<boolean> = observable(false);
    public readonly storageFootprint$: Observable<StorageFootprint | null> = observable<StorageFootprint | null>(null);
    public readonly processingTiming$: Observable<TranscriptionTiming | null> = observable<TranscriptionTiming | null>(
        null,
    );
    public readonly isSummaryPrepared$: Observable<boolean> = observable(true);
    public readonly isNotifyWhenReady$: Observable<boolean> = observable(false);

    public readonly homeView$: ObservableComputed<SettingsHomeView>;
    public readonly profileView$: ObservableComputed<SettingsProfileView>;
    public readonly securityView$: ObservableComputed<SettingsSecurityView>;
    public readonly storageView$: ObservableComputed<SettingsStorageView>;

    private nbAboutTaps = 0;

    public constructor(
        private readonly appConfig: AppConfig,
        private readonly appRouter: AppRouter,
        private readonly therapistRepository: TherapistRepository,
        private readonly databaseKeyfile: DatabaseKeyfileStore,
        private readonly storageFootprintReader: StorageFootprintReader,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly logger: AppLogger,
        private readonly keyEncryption: DatabaseKeyCipher,
        private readonly biometricKeyVault: BiometricKeyVault,
        private readonly localization: Localization,
        private readonly presenter: SettingsPresenter,
    ) {
        this.homeView$ = computed(() => this.presenter.getHomeView(this.getLoadedSettings()));
        this.profileView$ = computed(() => this.presenter.getProfileView(this.profile$.get()));
        this.securityView$ = computed(() =>
            this.presenter.getSecurityView(this.isBiometricOn$.get(), this.hasSecurityError$.get()),
        );
        this.storageView$ = computed(() => this.presenter.getStorageView(this.storageFootprint$.get()));
    }

    public goBack(): void {
        this.appRouter.back();
    }

    public async load(): Promise<void> {
        await Promise.all([this.loadProfile(), this.loadSecurity(), this.loadStorage(), this.loadProcessing()]);
    }

    public openProcessing(): void {
        this.appRouter.open(Routes.SETTINGS_PROCESSING);
    }

    public openProfile(): void {
        this.appRouter.open(Routes.SETTINGS_PROFILE);
    }

    public openScenario(): void {
        this.appRouter.open(Routes.SCENARIO_LOADER);
    }

    public openSecurity(): void {
        this.appRouter.open(Routes.SETTINGS_SECURITY);
    }

    public openStorage(): void {
        this.appRouter.open(Routes.SETTINGS_STORAGE);
    }

    public openVoice(): void {
        this.appRouter.open(Routes.SETTINGS_VOICE);
    }

    /** The fifth consecutive tap on "About" opens the developer console. */
    public registerAboutTap(): void {
        this.nbAboutTaps += 1;
        if (this.nbAboutTaps < SettingsState.ABOUT_TAPS_TO_DEV_CONSOLE) {
            return;
        }
        this.nbAboutTaps = 0;
        this.appRouter.open(Routes.DEV_CONSOLE);
    }

    /** Persists the summary preference; turning it off drops the summary items
     * still pending (running ones finish, completed ones stay). */
    public async saveSummaryPrepared(isOn: boolean): Promise<void> {
        try {
            const therapist = await this.therapistRepository.findCurrent();
            if (therapist == null) {
                return;
            }
            therapist.setSummaryPrepared(isOn);
            await this.therapistRepository.persist(therapist);
            this.isSummaryPrepared$.set(isOn);
            if (!isOn) {
                await this.removePendingSummaryItems();
            }
        } catch (error: unknown) {
            this.logger.warn('[SettingsState] summary preference save failed', {
                message: ErrorMessage.describe(error),
            });
        }
    }

    /** Persists the notify preference. No delivery exists yet: without a
     * notifier (expo-notifications is not a dependency) the flag is stored
     * and read, nothing is scheduled. */
    public async saveNotifyWhenReady(isOn: boolean): Promise<void> {
        try {
            const therapist = await this.therapistRepository.findCurrent();
            if (therapist == null) {
                return;
            }
            therapist.setNotifyWhenReady(isOn);
            await this.therapistRepository.persist(therapist);
            this.isNotifyWhenReady$.set(isOn);
        } catch (error: unknown) {
            this.logger.warn('[SettingsState] notify preference save failed', {
                message: ErrorMessage.describe(error),
            });
        }
    }

    /** Persists the transcription timing and re-modes the queued items still
     * waiting, so the new timing applies without re-onboarding. */
    public async saveTiming(timing: TranscriptionTiming): Promise<void> {
        try {
            const therapist = await this.therapistRepository.findCurrent();
            if (therapist == null) {
                return;
            }
            therapist.setProcessingTiming(timing);
            await this.therapistRepository.persist(therapist);
            this.processingTiming$.set(timing);
            await this.applyTimingToPendingItems(timing);
        } catch (error: unknown) {
            this.logger.warn('[SettingsState] timing save failed', { message: ErrorMessage.describe(error) });
        }
    }

    /** Enrolls or revokes the biometry slot; the toggle re-syncs from the keyfile. */
    public async setBiometricEnabled(isOn: boolean): Promise<void> {
        this.hasSecurityError$.set(false);
        try {
            if (isOn) {
                await this.enableBiometry();
            } else {
                await this.disableBiometry();
            }
        } catch (error: unknown) {
            this.logger.warn('[SettingsState] biometry toggle failed', { message: ErrorMessage.describe(error) });
            this.hasSecurityError$.set(true);
        }
        await this.loadSecurity();
    }

    private async applyTimingToPendingItems(timing: TranscriptionTiming): Promise<void> {
        const pending = await this.queueItemRepository.find({ status: QueueItemStatus.Pending });
        const failed = await this.queueItemRepository.find({ status: QueueItemStatus.Failed });
        const mode = ProcessingProfile.modeOfTiming(timing);
        for (const item of [...pending, ...failed]) {
            item.setExecutionMode(mode);
        }
        await this.queueItemRepository.persistMany([...pending, ...failed]);
    }

    private async disableBiometry(): Promise<void> {
        const content = await this.databaseKeyfile.read();
        const alias = content.slots.biometry?.alias ?? null;
        await this.databaseKeyfile.write(this.keyEncryption.revokeBiometrySlot(content));
        if (alias !== null) {
            await this.biometricKeyVault.delete(alias);
        }
    }

    /** The master password always unlocks the vault; the keyfile's biometry slot adds the device biometrics. */
    private async enableBiometry(): Promise<void> {
        const dbKey = Database.getDatabaseKey();
        const content = await this.databaseKeyfile.read();
        const alias = this.keyEncryption.createBiometryAlias();
        const ll = this.localization.getLL();
        await this.biometricKeyVault.createWrappingKey(alias);
        try {
            const encrypted = await this.biometricKeyVault.wrap(
                alias,
                dbKey,
                ll.unlockVault.biometryTitle(),
                ll.unlockVault.biometryCancel(),
            );
            await this.databaseKeyfile.write(this.keyEncryption.withBiometrySlot(content, alias, encrypted));
        } catch (error: unknown) {
            await this.biometricKeyVault.delete(alias);
            throw error;
        }
    }

    private getLoadedSettings(): LoadedSettings {
        return new LoadedSettings(
            this.profile$.get(),
            this.isSecurityRead$.get(),
            this.isBiometricOn$.get(),
            this.storageFootprint$.get(),
            this.processingTiming$.get(),
            this.appConfig.isScenarioMode,
        );
    }

    private async loadProcessing(): Promise<void> {
        try {
            const therapist = await this.therapistRepository.findCurrent();
            if (therapist == null) {
                return;
            }
            this.processingTiming$.set(SettingsState.parseTiming(therapist.getProcessingTiming()));
            this.isSummaryPrepared$.set(therapist.getIsSummaryPrepared());
            this.isNotifyWhenReady$.set(therapist.getIsNotifyWhenReady());
        } catch (error: unknown) {
            this.logger.warn('[SettingsState] processing load failed', { message: ErrorMessage.describe(error) });
        }
    }

    private async loadProfile(): Promise<void> {
        try {
            const therapist = await this.therapistRepository.findCurrent();
            if (therapist === null) {
                return;
            }
            this.profile$.set(
                new LoadedSettingsProfile(therapist.getName(), therapist.getEmail(), therapist.getDefaultLanguageTag()),
            );
        } catch (error: unknown) {
            this.logger.warn('[SettingsState] profile load failed', { message: ErrorMessage.describe(error) });
        }
    }

    private async loadSecurity(): Promise<void> {
        try {
            const hasBiometry =
                (await this.databaseKeyfile.exists()) &&
                (await this.databaseKeyfile.read()).slots.biometry !== undefined;
            this.isBiometricOn$.set(hasBiometry);
            this.isSecurityRead$.set(true);
        } catch (error: unknown) {
            this.logger.warn('[SettingsState] security load failed', { message: ErrorMessage.describe(error) });
        }
    }

    private async loadStorage(): Promise<void> {
        try {
            this.storageFootprint$.set(await this.storageFootprintReader.measure());
        } catch (error: unknown) {
            this.logger.warn('[SettingsState] storage load failed', { message: ErrorMessage.describe(error) });
        }
    }

    private async removePendingSummaryItems(): Promise<void> {
        const pending = await this.queueItemRepository.find({ status: QueueItemStatus.Pending });
        for (const item of pending) {
            if (item.getStep() === StepKey.EncounterSummary) {
                await this.queueItemRepository.delete(item);
            }
        }
    }

    private static parseTiming(value: string): TranscriptionTiming {
        return Object.values(TranscriptionTiming).includes(value as TranscriptionTiming)
            ? (value as TranscriptionTiming)
            : TranscriptionTiming.AsSoonAsPossible;
    }
}

Container.register(
    SettingsState,
    () =>
        new SettingsState(
            Container.get(AppConfig),
            Container.get(AppRouter),
            Container.get(TherapistRepository),
            Container.get(DatabaseKeyfileStore),
            Container.get(StorageFootprintReader),
            Container.get(QueueItemRepository),
            Container.get(AppLogger),
            Container.get(DatabaseKeyCipher),
            Container.get(BiometricKeyVault),
            Container.get(Localization),
            Container.get(SettingsPresenter),
        ),
);
