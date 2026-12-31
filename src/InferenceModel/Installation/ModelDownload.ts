import { observable } from '@legendapp/state';
import type { InferenceModelFile, ModelConfig } from '@/Api';
import type { AppLogger } from '@/Core/AppLogger';
import { ModelDownloadTask } from '@/Entity/ModelDownloadTask';
import type { ChecksumVerifier } from './ChecksumVerifier';
import { DownloadState } from './Value/DownloadState';
import { HttpFileTransfer } from './HttpFileTransfer';
import type { ModelArtifactStorage } from './ModelArtifactStorage';
import { ModelInstallationAnnouncer } from './ModelInstallationAnnouncer';
import { ErrorMessage } from '@/Exception';

/**
 * ModelDownload – Executes a single download task with state and progress tracking.
 * Single Responsibility: Execute the download process for a queued item.
 */
export class ModelDownload {
    /** Error message used to identify user‑cancelled downloads */
    private static readonly CANCELLATION_ERROR_MESSAGE = 'Download cancelled by user';
    public readonly currentFileName$ = observable<string | undefined>(undefined);
    public readonly currentFileProgress$ = observable<number>(0);
    public readonly error$ = observable<string | undefined>(undefined);
    public readonly progress$ = observable<number>(0);
    public readonly state$ = observable<DownloadState>(DownloadState.Pending);

    public constructor(
        private readonly logger: AppLogger,
        private readonly queueEntity: ModelDownloadTask,
        private readonly modelConfig: ModelConfig,
        private readonly checksumVerifier: ChecksumVerifier,
        private readonly artifactStorage: ModelArtifactStorage,
        // SAFETY: default is a live feed with no subscribers - a notify is then a no-op
        private readonly installationAnnouncer: ModelInstallationAnnouncer = new ModelInstallationAnnouncer(),
    ) {
        this.error$ = observable<string | undefined>(queueEntity.errorMessage || undefined);
        this.progress$ = observable<number>(queueEntity.progressPercent);
        this.state$ = observable<DownloadState>(queueEntity.status as unknown as DownloadState);
    }

    /**
     * Cancel the download; a no-op when not downloading.
     */
    public cancel(): void {
        if (this.isDownloading()) {
            this.setState(DownloadState.Cancelled);
            this.setError(ModelDownload.CANCELLATION_ERROR_MESSAGE);
        }
    }

    public get capability(): string {
        return this.queueEntity.capability;
    }

    public get config(): ModelConfig {
        return this.modelConfig;
    }

    /**
     * Create a download already in the `Completed` state.
     *
     * This is used when the model files are already present locally and we
     * want to hand back an observable object without performing any download
     * work or touching the queue database. The returned download will report
     * `state$ === DownloadState.Completed` and `progress$ === 100`.
     *
     * Note: the underlying `queueEntity` is a throwaway object that is **not**
     * persisted anywhere; its only purpose is to satisfy the download's
     * constructor requirements.
     */
    public static createCompleted(
        capability: string,
        config: ModelConfig,
        logger: AppLogger,
        artifactStorage: ModelArtifactStorage,
        checksumVerifier: ChecksumVerifier,
        installationAnnouncer: ModelInstallationAnnouncer = new ModelInstallationAnnouncer(),
    ): ModelDownload {
        // use entity helper to avoid repeating fields inline
        const fakeQueue = ModelDownloadTask.createCompleted(capability);

        const download = new ModelDownload(
            logger,
            fakeQueue,
            config,
            checksumVerifier,
            artifactStorage,
            installationAnnouncer,
        );
        // make sure observables are in the completed state using setters
        download.setState(DownloadState.Completed);
        download.setProgress(100);

        return download;
    }

    public getError(): string | undefined {
        return this.error$.get();
    }

    public getState(): DownloadState {
        return this.state$.get();
    }

    /**
     * Check if the download is in downloading state.
     */
    public isDownloading(): boolean {
        const currentState = this.getState();

        return currentState === DownloadState.Downloading;
    }

    /**
     * Start the download process.
     * Updates observables and the queue entity as the download proceeds.
     */
    public async start(): Promise<void> {
        // Ensure directories exist and wait for completion
        await this.artifactStorage.ensureDirectories(this.modelConfig);

        let totalBytesDownloaded = 0;
        const totalModelBytes = this.totalBytes;

        try {
            // Update state to Downloading
            this.setState(DownloadState.Downloading);
            this.logger.debug('[ModelDownload] Starting download task execution');

            for (const file of this.modelConfig.files) {
                await this.downloadFile(file, totalBytesDownloaded, totalModelBytes);
                totalBytesDownloaded += file.sizeBytes;
            }

            // Mark as completed
            this.setState(DownloadState.Completed);
            this.setProgress(100);

            this.logger.debug('[ModelDownload] Download completed successfully');
            // a fresh model unblocks the processing that was waiting for it
            this.installationAnnouncer.notifyModelInstalled();
        } catch (error) {
            // Mark as failed
            this.setState(DownloadState.Failed);
            const errorMessage = ErrorMessage.describe(error);
            this.setError(errorMessage);

            this.logger.error('[ModelDownload] Download failed', error);

            throw error;
        }
    }

    /**
     * Download a single file and verify its checksum.
     */
    private async downloadFile(
        file: InferenceModelFile,
        totalBytesDownloaded: number,
        totalModelBytes: number,
    ): Promise<void> {
        const filename = new URL(file.url).pathname.split('/').pop() ?? 'unknown';
        this.currentFileName$.set(filename);
        this.currentFileProgress$.set(0);

        const destination = this.artifactStorage.getFile(this.modelConfig, file);
        if (destination.exists && destination.size === file.sizeBytes) {
            this.currentFileProgress$.set(100);
            this.logger.debug('[ModelDownload] file already on disk, skipping', { filename });

            return;
        }
        const transfer = new HttpFileTransfer(destination, this.logger);

        await transfer.download(file.url, file.sizeBytes, (chunkProgress: number) => {
            const fileBytesDownloaded = chunkProgress * file.sizeBytes;
            const currentFileProgress = chunkProgress * 100;

            this.currentFileProgress$.set(currentFileProgress);

            const overallProgress = (totalBytesDownloaded + fileBytesDownloaded) / totalModelBytes;
            const progressPercent = overallProgress * 100;

            this.setProgress(progressPercent);
        });

        // the strict checksum gates the promotion: a corrupted part is
        // discarded (never reused) and surfaces as a download failure
        try {
            await this.checksumVerifier.verify(transfer.partFile, file.hash);
        } catch (error: unknown) {
            transfer.discard();
            throw error;
        }
        await transfer.promote();
    }

    /**
     * Set error message observable.
     */
    private setError(error: string | undefined): void {
        this.error$.set(error);
    }

    /**
     * Update progress (0‑100).
     */
    private setProgress(progress: number): void {
        this.progress$.set(progress);
    }

    /**
     * Set the current download state.
     */
    private setState(state: DownloadState): void {
        this.state$.set(state);
    }

    /**
     * Total bytes for all files in this download's model config.
     */
    private get totalBytes(): number {
        return this.modelConfig.files.reduce((sum, file) => sum + file.sizeBytes, 0);
    }
}
