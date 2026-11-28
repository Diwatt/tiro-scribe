/**
 * HomeState
 *
 * Manages UI state related to the Home screen (banner, download progress,
 * "initializing AI" indicator, and interactions with the global activity bar).
 *
 * This is intentionally small and focused - keep business logic in services.
 */

import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { ActiveModelDownloads } from '@/InferenceModel/Installation/ActiveModelDownloads';
import { Installer } from '@/InferenceModel/Installation/Installer';
import { PipelineLifecycle } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { type EncounterPreview, EncounterScreenDisplay } from '@/Screen/Display';
import { WifiVerifier } from '@/Service/WifiVerifier';

export class HomeState {
    /** How many encounters the home's recent list carries. */
    public static readonly RECENT_ENCOUNTER_MAX = 5;

    public readonly activeDownloads: Observable<ActiveModelDownloads> = observable(new ActiveModelDownloads());
    public readonly setupModalVisible: Observable<boolean> = observable(false);
    public readonly setupBannerVisible: Observable<boolean> = observable(false);
    public readonly downloadSizeMB: Observable<number> = observable(0);
    public readonly initialized: Observable<boolean> = observable(false);
    /** The encounters whose queue still holds work, counted from the queue
     * repository at construction and on every pipeline processing-finished event. */
    public readonly nbWaitingEncounters: Observable<number> = observable(0);
    /** The most recent encounters as the home lists them, refreshed on every
     * pipeline processing-finished event. */
    public readonly recentEncounters: Observable<EncounterPreview[]> = observable([]);

    private readonly wifiVerifier: WifiVerifier;
    private wifiCheckInterval: ReturnType<typeof setInterval> | null = null;
    private readonly wifiCheckIntervalMs = 2000;

    public constructor(
        private readonly logger: AppLogger,
        private readonly appRouter: AppRouter,
        private readonly modelSetup: Installer,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly screenDisplay: EncounterScreenDisplay,
        private readonly pipelineLifecycle: PipelineLifecycle,
    ) {
        this.wifiVerifier = new WifiVerifier();
        this.pipelineLifecycle.onProcessingFinished(() => {
            void this.refreshNbWaitingEncounters();
            void this.refreshRecentEncounters();
        });
        void this.refreshNbWaitingEncounters();
        void this.refreshRecentEncounters();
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

        const modelsReady = await this.isAllModelsReady();
        if (!modelsReady) {
            // Check Wi-Fi status and determine next action
            await this.checkWifiAndProceed();
        }
        this.initialized.set(true);
    }

    /**
     * Open Wi-Fi settings and start monitoring for Wi-Fi availability.
     * When Wi-Fi becomes available, the download will start automatically.
     */
    public async openWifiSettings(): Promise<void> {
        await this.wifiVerifier.openSettings();
        await this.startWifiMonitoring();
    }

    /**
     * Proceed with download on cellular network (user confirmed).
     */
    public async proceedWithCellularDownload(): Promise<void> {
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
        this.activeDownloads.set(await this.modelSetup.getActiveDownloads());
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

    /**
     * Navigate to recording screen using the app router.
     */
    public navigateToRecording(autoStart = false): void {
        const path = autoStart ? '/main/recording?autoStart=true' : '/main/recording';
        try {
            this.appRouter.push(path);
        } catch (err) {
            this.logger.error('[HomeState] navigation to recording failed', { error: err });
        }
    }

    /**
     * Check Wi-Fi status and either start download or show modal.
     */
    private async checkWifiAndProceed(): Promise<void> {
        const isConnected = await this.wifiVerifier.isConnected();

        if (isConnected) {
            // Wi-Fi is available - start download immediately
            await this.beginModelDownload();
        } else {
            // Wi-Fi not available - show modal to prompt user
            this.downloadSizeMB.set(Math.round(await this.modelSetup.getTotalDownloadSizeMB()));
            this.presentSetupModal();
        }
    }

    private async refreshNbWaitingEncounters(): Promise<void> {
        try {
            this.nbWaitingEncounters.set(await this.queueItemRepository.countEncountersWithUnfinishedWork());
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.logger.error('[HomeState] waiting count failed', { message });
        }
    }

    /** The home's recent list reads the persisted encounters (newest first):
     * the excerpt is the transcript's opening words, empty while the session
     * still waits for its passes. */
    private async refreshRecentEncounters(): Promise<void> {
        try {
            const encounters = await this.encounterRepository.findRecent(HomeState.RECENT_ENCOUNTER_MAX);
            const previews: EncounterPreview[] = [];
            for (const encounter of encounters) {
                const transcription = await this.encounterRepository.findTranscriptionOf(encounter);
                const firstTurn = transcription?.getSpeechTurns()[0];
                previews.push(
                    this.screenDisplay.getPreviewOf(
                        encounter.getUuid(),
                        encounter.getCreatedAt(),
                        firstTurn?.text ?? '',
                    ),
                );
            }
            this.recentEncounters.set(previews);
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.logger.error('[HomeState] recent encounters failed', { message });
        }
    }

    /**
     * Start periodically checking for Wi-Fi connectivity.
     * When Wi-Fi becomes available, automatically begins the model download.
     */
    private async startWifiMonitoring(): Promise<void> {
        if (this.wifiCheckInterval !== null) {
            return;
        }

        this.wifiCheckInterval = setInterval(async () => {
            const isConnected = await this.wifiVerifier.isConnected();
            if (isConnected) {
                await this.stopWifiMonitoring();
                await this.beginModelDownload();
            }
        }, this.wifiCheckIntervalMs);
    }

    /**
     * Stop the Wi-Fi connectivity check interval.
     */
    private async stopWifiMonitoring(): Promise<void> {
        if (this.wifiCheckInterval !== null) {
            clearInterval(this.wifiCheckInterval);
            this.wifiCheckInterval = null;
        }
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
            Container.get(QueueItemRepository),
            Container.get(EncounterRepository),
            Container.get(EncounterScreenDisplay),
            Container.get(PipelineLifecycle),
        ),
);
