import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { AsrEngineKind, AsrEngineProfile, AsrEngineSetting } from '@/InferenceModel/Asr';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import { Localization } from '@/Localization';
import { ModelCache, PipelineLifecycle } from '@/Pipeline';

/**
 * AsrEngineSwitchState - the DevConsole A/B switch: picks the active engine,
 * unloads the running ASR model, downloads the matching catalogue variant and
 * wakes the pipeline once the bundle is ready.
 */
export class AsrEngineSwitchState {
    public readonly downloadSummary = observable<string | null>(null);
    public readonly error = observable<string | null>(null);
    public readonly isDownloading = observable(false);

    public constructor(
        private readonly asrEngineSetting: AsrEngineSetting,
        private readonly downloader: Downloader,
        private readonly modelCache: ModelCache,
        private readonly pipelineLifecycle: PipelineLifecycle,
        private readonly localization: Localization,
        private readonly logger: AppLogger,
    ) {}

    public async select(kind: AsrEngineKind): Promise<void> {
        this.error.set(null);
        this.downloadSummary.set(null);
        await this.asrEngineSetting.select(kind);
        try {
            await this.modelCache.unloadCapabilities([AsrEngineProfile.CAPABILITY]);
            const download = await this.downloader.download(AsrEngineProfile.CAPABILITY, this.localization.getLocale());
            this.watchDownload(download, AsrEngineProfile.getOf(kind).catalogueVariantId);
            this.pipelineLifecycle.requestProcessing();
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.error.set(message);
            this.isDownloading.set(false);
            this.logger.warn('[AsrEngineSwitchState] engine switch failed', { message });
        }
    }

    private applyDownloadState(download: ModelDownload, variantId: string, state: DownloadState): void {
        if (state === DownloadState.Completed) {
            this.isDownloading.set(false);
            this.downloadSummary.set(`${variantId} installed`);

            return;
        }
        if (state === DownloadState.Failed || state === DownloadState.Cancelled) {
            this.isDownloading.set(false);
            this.error.set(download.getError() ?? `${variantId} download ${state}`);

            return;
        }
        this.isDownloading.set(true);
        this.downloadSummary.set(`${variantId} · ${Math.round(download.progress$.get())}%`);
    }

    private watchDownload(download: ModelDownload, variantId: string): void {
        const state = download.getState();
        this.applyDownloadState(download, variantId, state);
        if (
            state === DownloadState.Completed ||
            state === DownloadState.Failed ||
            state === DownloadState.Cancelled
        ) {
            return;
        }
        download.progress$.onChange(({ value }) => {
            this.downloadSummary.set(`${variantId} · ${Math.round(value)}%`);
        });
        download.state$.onChange(({ value }) => {
            this.applyDownloadState(download, variantId, value);
        });
    }
}

Container.register(
    AsrEngineSwitchState,
    () =>
        new AsrEngineSwitchState(
            Container.get(AsrEngineSetting),
            Container.get(Downloader),
            Container.get(ModelCache),
            Container.get(PipelineLifecycle),
            Container.get(Localization),
            Container.get(AppLogger),
        ),
);
