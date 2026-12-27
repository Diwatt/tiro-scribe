import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import * as Battery from 'expo-battery';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { DownloadNetworkRefusal, ModelDownloadBlockedException } from '@/Exception';
import { DownloadNetworkAuthorizer } from '@/InferenceModel/Installation/DownloadNetworkAuthorizer';
import { Installer } from '@/InferenceModel/Installation/Installer';
import { ModelDownloadProgress } from '@/InferenceModel/Installation/ModelDownloadProgress';
import { PipelineLifecycle, SystemDeviceStateReader } from '@/Pipeline';
import { DiskSpaceReader } from '@/Service/DiskSpaceReader';
import { WifiVerifier } from '@/Service/WifiVerifier';
import { EncounterPreviewLoader } from '@/State/Encounter/EncounterPreviewLoader';
import type { EncounterPreview } from '@/ViewData';
import type { HomeSubjectPrompt } from './Value/HomeSubjectPrompt';
import { HomeSubjectPromptLoader } from './HomeSubjectPromptLoader';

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
    public readonly setupBannerVisible: Observable<boolean> = observable(false);
    /** Which warning the setup modal shows: the Wi-Fi demand, or the honest
     * fallback when the interface type could not be confirmed. */
    public readonly isUnknownConnection: Observable<boolean> = observable(false);
    public readonly downloadSizeMB: Observable<number> = observable(0);
    public readonly initialized: Observable<boolean> = observable(false);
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
    ) {
        this.pipelineLifecycle.onProcessingFinished(() => {
            void this.refreshCharging();
            this.refreshAvailableDiskBytes();
            void this.reloadRecentEncounters();
            void this.reloadSubjectPrompt();
        });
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
            if (!modelsReady) {
                await this.beginDownloadOrSurfaceRefusal();
            }
            this.initialized.set(true);
        } catch (error: unknown) {
            // the boot never rejects: an unreachable API reads like an offline
            // device, so the banner shows and the next mount retries
            const message = error instanceof Error ? error.message : String(error);
            this.logger.warn('[HomeState] setup check failed, surfacing the offline banner', { message });
            this.setupBannerVisible.set(true);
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
        this.setupBannerVisible.set(false);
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
     * Shows the setup banner as fallback.
     */
    public closeSetupModal(): void {
        this.setupModalVisible.set(false);
        this.setupBannerVisible.set(true);
    }

    /**
     * Hide the setup banner.
     */
    public hideSetupBanner(): void {
        this.setupBannerVisible.set(false);
    }

    /** Opens the transcription queue from the home tiles. */
    public openQueue(): void {
        this.appRouter.push(HomeState.QUEUE_PATH);
    }

    /** Opens the full encounters list, including the encounters without an attributed subject. */
    public openAllEncounters(): void {
        this.appRouter.push(HomeState.ALL_ENCOUNTERS_PATH);
    }

    /** Opens the pre-encounter sheet: the subject and phone checks are chosen before any capture starts. */
    public openPreEncounter(): void {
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
     * modal asks for the cellular consent and the banner covers offline. */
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

    private async surfaceNetworkRefusal(refusal: DownloadNetworkRefusal): Promise<void> {
        if (refusal === DownloadNetworkRefusal.WifiRequired || refusal === DownloadNetworkRefusal.UnknownConnection) {
            this.isUnknownConnection.set(refusal === DownloadNetworkRefusal.UnknownConnection);
            this.downloadSizeMB.set(Math.round(await this.modelSetup.getTotalDownloadSizeMB()));
            this.presentSetupModal();

            return;
        }
        this.setupBannerVisible.set(true);
    }

    private refreshAvailableDiskBytes(): void {
        try {
            this.availableDiskBytes.set(this.diskSpace.getAvailableBytes());
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.logger.error('[HomeState] free disk space read failed', { message });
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

    private startWifiMonitoring(): void {
        if (this.wifiRetryUnsubscribe !== null) {
            return;
        }
        this.wifiRetryUnsubscribe = this.networkAuthorizer.onDownloadAllowed(() => {
            void this.retryDownloadUntilAllowed();
        });
    }

    private async retryDownloadUntilAllowed(): Promise<void> {
        try {
            await this.beginModelDownload();
            this.stopWifiMonitoring();
        } catch (error) {
            if (!(error instanceof ModelDownloadBlockedException)) {
                const message = error instanceof Error ? error.message : String(error);
                this.logger.error('[HomeState] retry download failed', { message });
            }
        }
    }

    private stopWifiMonitoring(): void {
        this.wifiRetryUnsubscribe?.();
        this.wifiRetryUnsubscribe = null;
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
        ),
);
