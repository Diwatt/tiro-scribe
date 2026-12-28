import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { DownloadNetworkRefusal, ModelDownloadBlockedException } from '@/Exception';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import { Installer } from '@/InferenceModel/Installation/Installer';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import { Localization } from '@/Localization';
import type { ModelStorageRow } from '@/ViewData';
import { type ModelGroupKey, ModelsFormatter } from '@/ViewData';
import { HomeState } from '@/State/Home/HomeState';

/**
 * ModelsScreenState - the models page: the live download list owned by the
 * home, the failure retry and the network refusal that opens the Wi-Fi modal.
 */
export class ModelsScreenState {
    public readonly isWifiModalVisible: Observable<boolean> = observable(false);
    public readonly isUnknownConnection: Observable<boolean> = observable(false);
    public readonly downloadSizeMB: Observable<number> = observable(0);
    public readonly error: Observable<string | null> = observable<string | null>(null);

    public constructor(
        private readonly homeState: HomeState,
        private readonly downloader: Downloader,
        private readonly installer: Installer,
        private readonly localization: Localization,
        private readonly logger: AppLogger,
        private readonly modelsFormatter: ModelsFormatter,
    ) {}

    public closeWifiModal(): void {
        this.isWifiModalVisible.set(false);
    }

    public async downloadAnyway(): Promise<void> {
        this.isWifiModalVisible.set(false);
        try {
            await this.homeState.proceedWithCellularDownload();
        } catch (error: unknown) {
            await this.handleActionFailure(error, '[ModelsScreenState] download consent failed', true);
        }
    }

    /** The live downloads owned by the home: the page never starts a second queue. */
    public getDownloads(): readonly ModelDownload[] {
        return this.homeState.downloadProgress.get().getDownloads();
    }

    /** The installed-model rows of the storage screen, from the same live downloads. */
    public getStorageRows(): readonly ModelStorageRow[] {
        return this.modelsFormatter.getStorageRowsOf(this.getDownloads());
    }

    public async load(): Promise<void> {
        this.error.set(null);
        if (this.getDownloads().length > 0) {
            return;
        }
        try {
            await this.homeState.beginModelDownload();
        } catch (error: unknown) {
            await this.handleActionFailure(error, '[ModelsScreenState] load failed', true);
        }
    }

    public async openWifiSettings(): Promise<void> {
        this.isWifiModalVisible.set(false);
        await this.homeState.openWifiSettings();
    }

    /** Retries the failed downloads of one row, of every row when no row is named, or loads again when nothing loaded. */
    public async retry(modelKey?: ModelGroupKey): Promise<void> {
        this.error.set(null);
        const downloads = this.getDownloads();
        if (downloads.length === 0) {
            await this.load();
            return;
        }
        const capabilities = modelKey === undefined ? null : ModelsFormatter.getCapabilitiesOf(modelKey);
        const failedDownloads = downloads.filter(
            (download) =>
                ModelsScreenState.isFailedState(download.getState()) &&
                (capabilities === null || capabilities.includes(download.capability)),
        );
        if (failedDownloads.length === 0) {
            return;
        }
        try {
            await Promise.all(
                failedDownloads.map((download) =>
                    this.downloader.retryDownload(download, this.localization.getLocale()),
                ),
            );
        } catch (error: unknown) {
            await this.handleActionFailure(error, '[ModelsScreenState] retry failed', false);
        }
    }

    private async getDownloadSizeMB(): Promise<number> {
        const homeSize = this.homeState.downloadSizeMB.get();
        if (homeSize > 0) {
            return homeSize;
        }
        try {
            return Math.round(await this.installer.getTotalDownloadSizeMB());
        } catch {
            return 0;
        }
    }

    private async handleActionFailure(error: unknown, context: string, shouldSetError: boolean): Promise<void> {
        if (error instanceof ModelDownloadBlockedException) {
            await this.presentRefusal(error.refusal);
            return;
        }
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(context, { message });
        if (shouldSetError) {
            this.error.set(this.localization.getLL().models.loadFailed());
        }
    }

    private static isFailedState(state: DownloadState): boolean {
        return state === DownloadState.Failed || state === DownloadState.Cancelled;
    }

    private async presentRefusal(refusal: DownloadNetworkRefusal): Promise<void> {
        this.isUnknownConnection.set(refusal === DownloadNetworkRefusal.UnknownConnection);
        this.downloadSizeMB.set(await this.getDownloadSizeMB());
        this.isWifiModalVisible.set(true);
    }
}

Container.register(
    ModelsScreenState,
    () =>
        new ModelsScreenState(
            Container.get(HomeState),
            Container.get(Downloader),
            Container.get(Installer),
            Container.get(Localization),
            Container.get(AppLogger),
            Container.get(ModelsFormatter),
        ),
);
