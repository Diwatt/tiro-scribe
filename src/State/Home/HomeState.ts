import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import * as Battery from 'expo-battery';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { DownloadNetworkRefusal, ModelDownloadBlockedException } from '@/Exception';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import { DownloadNetworkAuthorizer } from '@/InferenceModel/Installation/DownloadNetworkAuthorizer';
import { Installer } from '@/InferenceModel/Installation/Installer';
import { ModelDownloadProgress } from '@/InferenceModel/Installation/ModelDownloadProgress';
import { ConnectionKind } from '@/InferenceModel/Installation/NetworkStateReader';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import { Localization } from '@/Localization';
import { PipelineLifecycle, SystemDeviceStateReader } from '@/Pipeline';
import { DiskSpaceReader } from '@/Service/DiskSpaceReader';
import { WifiVerifier } from '@/Service/WifiVerifier';
import { EncounterPreviewLoader } from '@/State/Encounter/EncounterPreviewLoader';
import type { EncounterPreview, ModelInstallSummary } from '@/ViewData';
import { ModelsFormatter } from '@/ViewData';
import { HomeSubjectPromptLoader } from './HomeSubjectPromptLoader';
import type { HomeSubjectPrompt } from './Value/HomeSubjectPrompt';

/**
 * HomeState
 *
 * Manages UI state related to the Home screen (banner, download progress,
 * "initializing AI" indicator, and interactions with the global activity bar).
 *
 * This is intentionally small and focused - keep business logic in services.
 */
export class HomeState {
    /** How many encounters the home's recent list carries. */
    public static readonly RECENT_ENCOUNTER_MAX = 5;
    public static readonly QUEUE_PATH = '/main/queue';
    public static readonly ALL_ENCOUNTERS_PATH = '/main/encounters';
    public static readonly PRE_ENCOUNTER_PATH = '/main/pre-encounter';
    public static readonly MODELS_PATH = '/main/models';
    public static readonly ANALYSIS_PATH_PREFIX = '/main/analysis/';
    public static readonly ENCOUNTER_PATH_PREFIX = '/main/encounter/';
    public static readonly IDENTIFY_PATH_PREFIX = '/main/identify/';

    public readonly downloadProgress: Observable<ModelDownloadProgress> = observable(new ModelDownloadProgress());
    public readonly setupModalVisible: Observable<boolean> = observable(false);
    /** Which warning the setup modal shows: the Wi-Fi demand, or the honest
     * fallback when the interface type could not be confirmed. */
    public readonly isUnknownConnection: Observable<boolean> = observable(false);
    public readonly downloadSizeMB: Observable<number> = observable(0);
    public readonly initialized: Observable<boolean> = observable(false);
    /** Whether the installer confirmed every required model on disk at boot. */
    public readonly isAllModelsInstalled: Observable<boolean> = observable(false);
    /** Whether the device currently has no usable connection. */
    public readonly isOffline: Observable<boolean> = observable(false);
    /** Whether starting the installation itself failed (unreachable catalogue, start error). */
    public readonly isInstallStartFailed: Observable<boolean> = observable(false);
    /** Whole catalogue size in bytes, read from the API when no download list exists yet. */
    public readonly catalogueTotalBytes: Observable<number> = observable(0);
    /** The free space left on the device, read at construction and on every
     * pipeline processing-finished event; null when the platform could not answer. */
    public readonly availableDiskBytes: Observable<number | null> = observable<number | null>(null);
    /** The most recent encounters as the home lists them, refreshed on every
     * pipeline processing-finished event. */
    public readonly recentEncounters: Observable<EncounterPreview[]> = observable([]);
    /** The subject card shown above the recent list: a provisional voice to identify,
     * or the first subject waiting for its symbolic name; null when nothing waits. */
    public readonly subjectPrompt: Observable<HomeSubjectPrompt | null> = observable<HomeSubjectPrompt | null>(null);
    /** Whether the device is plugged in; seeds the waiting tile's honest label. */
    public readonly isCharging: Observable<boolean> = observable(false);

    private wifiRetryUnsubscribe: (() => void) | null = null;

    public constructor(
        private readonly logger: AppLogger,
        private readonly appRouter: AppRouter,
        private readonly modelSetup: Installer,
        private readonly networkAuthorizer: DownloadNetworkAuthorizer,
        private readonly previewLoader: EncounterPreviewLoader,
        private readonly subjectPromptLoader: HomeSubjectPromptLoader,
        private readonly pipelineLifecycle: PipelineLifecycle,
        private readonly diskSpace: DiskSpaceReader,
        private readonly wifiVerifier: WifiVerifier,
        private readonly deviceStateReader: SystemDeviceStateReader,
        private readonly downloader: Downloader,
        private readonly modelsFormatter: ModelsFormatter,
        private readonly localization: Localization,
    ) {
        this.pipelineLifecycle.onProcessingFinished(() => {
            void this.refreshCharging();
            this.refreshAvailableDiskBytes();
            void this.reloadRecentEncounters();
            void this.reloadSubjectPrompt();
        });
        this.networkAuthorizer.onConnectionChange((connection) => this.handleConnectionChange(connection));
        this.refreshAvailableDiskBytes();
        void this.reloadRecentEncounters();
        void this.reloadSubjectPrompt();
        void this.refreshCharging();
        this.watchCharging();
    }

    /**
     * Ensure setup is complete - checks if models are downloaded.
     * If models are needed:
     *   - If Wi-Fi is connected: start download immediately
     *   - If Wi-Fi is NOT connected: show modal to prompt user to enable Wi-Fi
     * Safe to call multiple times - only runs once.
     */
    public async ensureSetupComplete(): Promise<void> {
        if (this.initialized.get()) {
            return;
        }

        try {
            const modelsReady = await this.isAllModelsReady();
            this.isAllModelsInstalled.set(modelsReady);
            if (!modelsReady) {
                await this.refreshCatalogueTotalBytes();
                await this.beginDownloadOrSurfaceRefusal();
            }
            this.initialized.set(true);
        } catch (error: unknown) {
            // the boot never rejects: an unreachable API reads like a failed
            // installation start, so the panel shows the retry and the next
            // attempt starts it again
            const message = error instanceof Error ? error.message : String(error);
            this.logger.warn('[HomeState] setup check failed, marking the installation failed', { message });
            this.isInstallStartFailed.set(true);
        }
    }

    /** Starts the installation when the models are not installed yet (panel Install action). */
    public async startInstallation(): Promise<void> {
        this.isInstallStartFailed.set(false);
        try {
            await this.beginDownloadOrSurfaceRefusal();
        } catch (error: unknown) {
            this.handleInstallStartFailure(error, '[HomeState] installation start failed');
        }
    }

    /** Retries the failed or paused downloads (panel Retry action), or starts from scratch. */
    public async retryInstallation(): Promise<void> {
        this.isInstallStartFailed.set(false);
        const downloads = this.downloadProgress.get().getDownloads();
        const retryable = downloads.filter((download) => HomeState.isRetryableState(download.getState()));
        if (retryable.length === 0) {
            await this.startInstallation();

            return;
        }
        try {
            await Promise.all(
                retryable.map((download) => this.downloader.retryDownload(download, this.localization.getLocale())),
            );
        } catch (error: unknown) {
            await this.handleRetryFailure(error);
        }
    }

    /**
     * Open Wi-Fi settings and start monitoring for Wi-Fi availability.
     * When Wi-Fi becomes available, the download will start automatically.
     */
    public async openWifiSettings(): Promise<void> {
        await this.wifiVerifier.openSettings();
        this.startWifiMonitoring();
    }

    /**
     * Proceed with download on cellular network (user confirmed).
     */
    public async proceedWithCellularDownload(): Promise<void> {
        this.networkAuthorizer.approveCellular();
        await this.beginModelDownload();
    }

    /**
     * Check if all required models are already downloaded.
     */
    public async isAllModelsReady(): Promise<boolean> {
        return this.modelSetup.isInstalled();
    }

    /**
     * Begin the model download process.
     */
    public async beginModelDownload(): Promise<void> {
        this.setupModalVisible.set(false);
        this.isInstallStartFailed.set(false);
        this.downloadProgress.set(await this.modelSetup.getDownloadProgress());
    }

    /**
     * Show the setup modal.
     */
    public presentSetupModal(): void {
        this.setupModalVisible.set(true);
    }

    /**
     * Close the setup modal without starting download.
     */
    public closeSetupModal(): void {
        this.setupModalVisible.set(false);
    }

    /** The overall model installation reading driving the panel and the record hero. */
    public getInstallSummary(): ModelInstallSummary {
        const downloads = this.downloadProgress.get().getDownloads();

        return this.modelsFormatter.getInstallSummaryOf(
            downloads,
            this.isAllModelsInstalled.get(),
            this.isOffline.get(),
            this.isInstallStartFailed.get(),
            this.catalogueTotalBytes.get(),
        );
    }

    /** Recording stays blocked until every required model is installed. */
    public isRecordingBlocked(): boolean {
        return this.getInstallSummary().isBlocked();
    }

    /** Opens the transcription queue from the home tiles. */
    public openQueue(): void {
        this.appRouter.push(HomeState.QUEUE_PATH);
    }

    /** Opens the full encounters list, including the encounters without an attributed subject. */
    public openAllEncounters(): void {
        this.appRouter.push(HomeState.ALL_ENCOUNTERS_PATH);
    }

    /** Opens the pre-encounter sheet once every required model is installed. */
    public openPreEncounter(): void {
        if (this.isRecordingBlocked()) {
            return;
        }
        this.appRouter.push(HomeState.PRE_ENCOUNTER_PATH);
    }

    /** Opens the models page from the download panel. */
    public openModels(): void {
        this.appRouter.push(HomeState.MODELS_PATH);
    }

    /** Opens the analysis follow-up while the encounter still waits, the fiche once it is done. */
    public openEncounter(encounterUuid: string, isPending: boolean): void {
        const prefix = isPending ? HomeState.ANALYSIS_PATH_PREFIX : HomeState.ENCOUNTER_PATH_PREFIX;
        this.appRouter.push(`${prefix}${encounterUuid}`);
    }

    /** Opens the voice identification screen on this encounter. */
    public openIdentification(encounterUuid: string): void {
        this.appRouter.push(`${HomeState.IDENTIFY_PATH_PREFIX}${encounterUuid}`);
    }

    /** Rereads the recent encounters: called at construction, on every focus and after a processing pass. */
    public async reloadRecentEncounters(): Promise<void> {
        try {
            this.recentEncounters.set(await this.previewLoader.loadRecent(HomeState.RECENT_ENCOUNTER_MAX));
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.logger.error('[HomeState] recent encounters failed', { message });
        }
    }

    /** Rereads the subject prompt: called at construction, on every focus and after a processing pass. */
    public async reloadSubjectPrompt(): Promise<void> {
        try {
            this.subjectPrompt.set(await this.subjectPromptLoader.load());
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.logger.error('[HomeState] subject prompt failed', { message });
        }
    }

    /** Begins the download; the network authorizer stays the one decision, the wifi
     * modal asks for the cellular consent and offline pauses until the network returns. */
    private async beginDownloadOrSurfaceRefusal(): Promise<void> {
        try {
            await this.beginModelDownload();
        } catch (error) {
            if (!(error instanceof ModelDownloadBlockedException)) {
                throw error;
            }
            await this.surfaceNetworkRefusal(error.refusal);
        }
    }

    private handleConnectionChange(connection: ConnectionKind): void {
        this.isOffline.set(connection === ConnectionKind.Offline);
        if (connection === ConnectionKind.Offline && this.isRecordingBlocked()) {
            this.startWifiMonitoring();
        }
    }

    private handleInstallStartFailure(error: unknown, context: string): void {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(context, { message });
        this.isInstallStartFailed.set(true);
    }

    private async handleRetryFailure(error: unknown): Promise<void> {
        if (error instanceof ModelDownloadBlockedException) {
            await this.surfaceNetworkRefusal(error.refusal);

            return;
        }
        this.handleInstallStartFailure(error, '[HomeState] retry failed');
    }

    private refreshAvailableDiskBytes(): void {
        try {
            this.availableDiskBytes.set(this.diskSpace.getAvailableBytes());
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.logger.error('[HomeState] free disk space read failed', { message });
        }
    }

    private async refreshCatalogueTotalBytes(): Promise<void> {
        const totalBytes = await this.modelSetup.getTotalDownloadBytes();
        if (totalBytes > 0) {
            this.catalogueTotalBytes.set(totalBytes);
        }
    }

    /** Retries the download the moment the policy allows it again: wifi
     * turned back on, or the consent covers the connection. */
    private async refreshCharging(): Promise<void> {
        try {
            const state = await this.deviceStateReader.read();
            this.isCharging.set(state.isCharging);
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.logger.warn('[HomeState] charging state unreadable, keeping the last reading', { message });
        }
    }

    private async resumeInstallation(): Promise<void> {
        this.stopWifiMonitoring();
        if (!this.isRecordingBlocked()) {
            return;
        }
        const downloads = this.downloadProgress.get().getDownloads();
        if (downloads.length > 0 && !downloads.some((download) => HomeState.isRetryableState(download.getState()))) {
            return;
        }
        await this.retryInstallation();
    }

    private startWifiMonitoring(): void {
        if (this.wifiRetryUnsubscribe !== null) {
            return;
        }
        this.wifiRetryUnsubscribe = this.networkAuthorizer.onDownloadAllowed(() => {
            void this.resumeInstallation();
        });
    }

    private stopWifiMonitoring(): void {
        this.wifiRetryUnsubscribe?.();
        this.wifiRetryUnsubscribe = null;
    }

    private async surfaceNetworkRefusal(refusal: DownloadNetworkRefusal): Promise<void> {
        if (refusal === DownloadNetworkRefusal.WifiRequired || refusal === DownloadNetworkRefusal.UnknownConnection) {
            this.isUnknownConnection.set(refusal === DownloadNetworkRefusal.UnknownConnection);
            this.downloadSizeMB.set(Math.round((await this.modelSetup.getTotalDownloadBytes()) / (1024 * 1024)));
            this.presentSetupModal();

            return;
        }
        this.isOffline.set(true);
        this.startWifiMonitoring();
    }

    private watchCharging(): void {
        try {
            Battery.addBatteryStateListener(({ batteryState }) => {
                this.isCharging.set(
                    batteryState === Battery.BatteryState.CHARGING || batteryState === Battery.BatteryState.FULL,
                );
            });
        } catch {
            // listener unavailable (Expo Go): the pull refresh on pipeline events keeps the label honest enough
        }
    }

    private static isRetryableState(state: DownloadState): boolean {
        return state === DownloadState.Failed || state === DownloadState.Cancelled || state === DownloadState.Paused;
    }
}

/**
 * Register HomeState in the app Container.
 */
Container.register(
    HomeState,
    () =>
        new HomeState(
            Container.get(AppLogger),
            Container.get(AppRouter),
            Container.get(Installer),
            Container.get(DownloadNetworkAuthorizer),
            Container.get(EncounterPreviewLoader),
            Container.get(HomeSubjectPromptLoader),
            Container.get(PipelineLifecycle),
            Container.get(DiskSpaceReader),
            Container.get(WifiVerifier),
            Container.get(SystemDeviceStateReader),
            Container.get(Downloader),
            Container.get(ModelsFormatter),
            Container.get(Localization),
        ),
);
