import type { Observable, ObservableComputed } from '@legendapp/state';
import { computed, observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { DownloadNetworkRefusal, ErrorMessage, ModelDownloadBlockedException } from '@/Exception';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import { Installer } from '@/InferenceModel/Installation/Installer';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import { Localization } from '@/Localization';
import type { ModelDownloadActions } from '@/ViewModel/ModelCatalog/ModelDownloadActions';
import { ModelInstallState } from '@/ViewModel/ModelCatalog/ModelInstallState';
import { ModelFormatter } from '@/ViewModel/ModelCatalog/ModelFormatter';
import type { ModelGroupKey } from '@/ViewModel/ModelCatalog/Value/ModelGroupKey';
import type { StoredModelView } from '@/ViewModel/ModelCatalog/Value/StoredModelView';
import { ModelCatalogPresenter } from './ModelCatalogPresenter';
import type { ModelCatalogView } from './Value/ModelCatalogView';

/**
 * ModelCatalogState - the models page: the live download list owned by the
 * home, the failure retry and the network refusal that opens the Wi-Fi modal.
 */
export class ModelCatalogState {
    public readonly isWifiModalVisible$: Observable<boolean> = observable(false);
    public readonly isUnknownConnection$: Observable<boolean> = observable(false);
    public readonly downloadSizeMB$: Observable<number> = observable(0);
    public readonly isLoadFailed$: Observable<boolean> = observable(false);
    public readonly view$: ObservableComputed<ModelCatalogView>;
    public readonly storageRows$: ObservableComputed<readonly StoredModelView[]>;

    public constructor(
        private readonly appRouter: AppRouter,
        private readonly modelInstall: ModelDownloadActions,
        private readonly downloader: Downloader,
        private readonly installer: Installer,
        private readonly localization: Localization,
        private readonly logger: AppLogger,
        private readonly presenter: ModelCatalogPresenter,
    ) {
        this.view$ = computed(() => this.presenter.getView(this.getDownloads(), this.isLoadFailed$.get()));
        this.storageRows$ = computed(() => this.presenter.getStorageRows(this.getDownloads()));
    }

    public closeWifiModal(): void {
        this.isWifiModalVisible$.set(false);
    }

    public async downloadAnyway(): Promise<void> {
        this.isWifiModalVisible$.set(false);
        try {
            await this.modelInstall.proceedWithCellularDownload();
        } catch (error: unknown) {
            await this.handleActionFailure(error, '[ModelCatalogState] download consent failed', true);
        }
    }

    /** The live downloads owned by the home: the page never starts a second queue. */
    public getDownloads(): readonly ModelDownload[] {
        return this.modelInstall.downloadProgress$.get().getDownloads();
    }

    public goBack(): void {
        this.appRouter.back();
    }

    public async load(): Promise<void> {
        this.isLoadFailed$.set(false);
        if (this.getDownloads().length > 0) {
            return;
        }
        try {
            await this.modelInstall.beginModelDownload();
        } catch (error: unknown) {
            await this.handleActionFailure(error, '[ModelCatalogState] load failed', true);
        }
    }

    public async openWifiSettings(): Promise<void> {
        this.isWifiModalVisible$.set(false);
        await this.modelInstall.openWifiSettings();
    }

    /** Retries the failed downloads of one row, of every row when no row is named, or loads again when nothing loaded. */
    public async retry(modelKey?: ModelGroupKey): Promise<void> {
        this.isLoadFailed$.set(false);
        const downloads = this.getDownloads();
        if (downloads.length === 0) {
            await this.load();

            return;
        }
        const capabilities = modelKey === undefined ? null : ModelFormatter.getCapabilities(modelKey);
        const failedDownloads = downloads.filter(
            (download) =>
                ModelCatalogState.isFailedState(download.getState()) &&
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
            await this.handleActionFailure(error, '[ModelCatalogState] retry failed', false);
        }
    }

    private async getDownloadSizeMB(): Promise<number> {
        const installSize = this.modelInstall.downloadSizeMB$.get();
        if (installSize > 0) {
            return installSize;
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
        this.logger.warn(context, { message: ErrorMessage.describe(error) });
        if (shouldSetError) {
            this.isLoadFailed$.set(true);
        }
    }

    private static isFailedState(state: DownloadState): boolean {
        return state === DownloadState.Failed || state === DownloadState.Cancelled;
    }

    private async presentRefusal(refusal: DownloadNetworkRefusal): Promise<void> {
        this.isUnknownConnection$.set(refusal === DownloadNetworkRefusal.UnknownConnection);
        this.downloadSizeMB$.set(await this.getDownloadSizeMB());
        this.isWifiModalVisible$.set(true);
    }
}

Container.register(
    ModelCatalogState,
    () =>
        new ModelCatalogState(
            Container.get(AppRouter),
            Container.get(ModelInstallState),
            Container.get(Downloader),
            Container.get(Installer),
            Container.get(Localization),
            Container.get(AppLogger),
            Container.get(ModelCatalogPresenter),
        ),
);
