import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { DownloadNetworkRefusal, ErrorMessage, ModelDownloadBlockedException } from '@/Exception';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import { DownloadNetworkAuthorizer } from '@/InferenceModel/Installation/DownloadNetworkAuthorizer';
import { Installer } from '@/InferenceModel/Installation/Installer';
import { ModelDownloadTracker } from '@/InferenceModel/Installation/ModelDownloadTracker';
import { ConnectionKind } from '@/InferenceModel/Installation/NetworkStateReader';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import { Localization } from '@/Localization';
import { AppStateObserver } from '@/Pipeline';
import { DeviceSettingsOpener } from '@/Service/DeviceSettingsOpener';
import type { ModelInstallSummary } from '@/ViewModel/Model/Value/ModelInstallSummary';
import { ModelsFormatter } from '@/ViewModel/Model/ModelsFormatter';
import type { ModelDownloadActions } from './ModelDownloadActions';
import type { RecordingReadiness } from './RecordingReadiness';

/**
 * ModelInstallState - the model installation the home panel and the models
 * screen share: the live downloads, the Wi-Fi consent modal, the network
 * policy pause and retry, and whether recording is blocked until every
 * required model lives on disk.
 */
export class ModelInstallState implements ModelDownloadActions, RecordingReadiness {
    public readonly downloadProgress$: Observable<ModelDownloadTracker> = observable(new ModelDownloadTracker());
    public readonly setupModalVisible$: Observable<boolean> = observable(false);
    /** Which warning the setup modal shows: the Wi-Fi demand, or the honest
     * fallback when the interface type could not be confirmed. */
    public readonly isUnknownConnection$: Observable<boolean> = observable(false);
    public readonly downloadSizeMB$: Observable<number> = observable(0);
    public readonly initialized$: Observable<boolean> = observable(false);
    /** Whether the installer confirmed every required model on disk at boot. */
    public readonly isAllModelsInstalled$: Observable<boolean> = observable(false);
    /** Whether the device currently has no usable connection. */
    public readonly isOffline$: Observable<boolean> = observable(false);
    /** Whether starting the installation itself failed (unreachable catalogue, start error). */
    public readonly isInstallStartFailed$: Observable<boolean> = observable(false);
    /** Whole catalogue size in bytes, read from the API when no download list exists yet. */
    public readonly catalogueTotalBytes$: Observable<number> = observable(0);

    private wifiRetryUnsubscribe: (() => void) | null = null;

    public constructor(
        private readonly logger: AppLogger,
        private readonly modelSetup: Installer,
        private readonly networkAuthorizer: DownloadNetworkAuthorizer,
        private readonly deviceSettingsOpener: DeviceSettingsOpener,
        private readonly downloader: Downloader,
        private readonly modelsFormatter: ModelsFormatter,
        private readonly localization: Localization,
        private readonly appStateObserver: AppStateObserver,
    ) {
        this.networkAuthorizer.onConnectionChange((connection) => this.handleConnectionChange(connection));
        // a download interrupted by the app suspension resumes where it stopped
        this.appStateObserver.onForeground(() => {
            void this.resumeInstallation();
        });
    }

    /**
     * Ensure setup is complete - checks if models are downloaded.
     * If models are needed:
     *   - If Wi-Fi is connected: start download immediately
     *   - If Wi-Fi is NOT connected: show modal to prompt user to enable Wi-Fi
     * Safe to call multiple times - only runs once.
     */
    public async ensureSetupComplete(): Promise<void> {
        if (this.initialized$.get()) {
            return;
        }

        try {
            const modelsReady = await this.isAllModelsReady();
            this.isAllModelsInstalled$.set(modelsReady);
            if (!modelsReady) {
                await this.refreshCatalogueTotalBytes();
                await this.beginDownloadOrSurfaceRefusal();
            }
            this.initialized$.set(true);
        } catch (error: unknown) {
            // the boot never rejects: an unreachable API reads like a failed
            // installation start, so the panel shows the retry and the next
            // attempt starts it again
            const message = ErrorMessage.describe(error);
            this.logger.warn('[ModelInstallState] setup check failed, marking the installation failed', { message });
            this.isInstallStartFailed$.set(true);
        }
    }

    /** Starts the installation when the models are not installed yet (panel Install action). */
    public async startInstallation(): Promise<void> {
        this.isInstallStartFailed$.set(false);
        try {
            await this.beginDownloadOrSurfaceRefusal();
        } catch (error: unknown) {
            this.handleInstallStartFailure(error, '[ModelInstallState] installation start failed');
        }
    }

    /** Retries the failed or paused downloads (panel Retry action), or starts from scratch. */
    public async retryInstallation(): Promise<void> {
        this.isInstallStartFailed$.set(false);
        const downloads = this.downloadProgress$.get().getDownloads();
        const retryable = downloads.filter((download) => ModelInstallState.isRetryableState(download.getState()));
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
        await this.deviceSettingsOpener.openWifiSettings();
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
        this.setupModalVisible$.set(false);
        this.isInstallStartFailed$.set(false);
        this.downloadProgress$.set(await this.modelSetup.getDownloadProgress());
    }

    /**
     * Show the setup modal.
     */
    public presentSetupModal(): void {
        this.setupModalVisible$.set(true);
    }

    /**
     * Close the setup modal without starting download.
     */
    public closeSetupModal(): void {
        this.setupModalVisible$.set(false);
    }

    /** The overall model installation reading driving the panel and the record hero. */
    public getInstallSummary(): ModelInstallSummary {
        const downloads = this.downloadProgress$.get().getDownloads();

        return this.modelsFormatter.getInstallSummary(
            downloads,
            this.isAllModelsInstalled$.get(),
            this.isOffline$.get(),
            this.isInstallStartFailed$.get(),
            this.catalogueTotalBytes$.get(),
        );
    }

    /** Recording stays blocked until every required model is installed. */
    public isRecordingBlocked(): boolean {
        return this.getInstallSummary().isBlocked();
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
        this.isOffline$.set(connection === ConnectionKind.Offline);
        if (connection === ConnectionKind.Offline && this.isRecordingBlocked()) {
            this.startWifiMonitoring();
        }
    }

    private handleInstallStartFailure(error: unknown, context: string): void {
        const message = ErrorMessage.describe(error);
        this.logger.warn(context, { message });
        this.isInstallStartFailed$.set(true);
    }

    private async handleRetryFailure(error: unknown): Promise<void> {
        if (error instanceof ModelDownloadBlockedException) {
            await this.surfaceNetworkRefusal(error.refusal);

            return;
        }
        this.handleInstallStartFailure(error, '[ModelInstallState] retry failed');
    }

    private async refreshCatalogueTotalBytes(): Promise<void> {
        const totalBytes = await this.modelSetup.getTotalDownloadBytes();
        if (totalBytes > 0) {
            this.catalogueTotalBytes$.set(totalBytes);
        }
    }

    private async resumeInstallation(): Promise<void> {
        this.stopWifiMonitoring();
        if (!this.isRecordingBlocked()) {
            return;
        }
        const downloads = this.downloadProgress$.get().getDownloads();
        if (downloads.length > 0 && !downloads.some((download) => ModelInstallState.isRetryableState(download.getState()))) {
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
            this.isUnknownConnection$.set(refusal === DownloadNetworkRefusal.UnknownConnection);
            this.downloadSizeMB$.set(Math.round((await this.modelSetup.getTotalDownloadBytes()) / (1024 * 1024)));
            this.presentSetupModal();

            return;
        }
        this.isOffline$.set(true);
        this.startWifiMonitoring();
    }

    private static isRetryableState(state: DownloadState): boolean {
        return state === DownloadState.Failed || state === DownloadState.Cancelled || state === DownloadState.Paused;
    }
}

Container.register(
    ModelInstallState,
    () =>
        new ModelInstallState(
            Container.get(AppLogger),
            Container.get(Installer),
            Container.get(DownloadNetworkAuthorizer),
            Container.get(DeviceSettingsOpener),
            Container.get(Downloader),
            Container.get(ModelsFormatter),
            Container.get(Localization),
            Container.get(AppStateObserver),
        ),
);
