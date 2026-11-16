import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { InferenceModelDownloaderException } from '@/Exception';
import type { ModelConfig } from '../Api';
import { DownloadQueue } from '../Entity';
import { ConfigProvider } from './ConfigProvider';
import { ChecksumVerifier } from './Download/ChecksumVerifier';
import { DownloadTaskExecutor } from './Download/DownloadTaskExecutor';
import { DownloadTaskManager } from './Download/DownloadTaskManager';
import type { ModelArtifact } from './Download/ModelArtifact';
import type { InferenceModelFileRole } from './Download/ModelArtifactStorage';
import { ModelArtifactStorage } from './Download/ModelArtifactStorage';
import { DownloadState } from './Download/Type';

// Re-export types from Api
export type { ModelConfig } from '../Api';

export class Downloader {
    public constructor(
        private readonly logger: AppLogger,
        private readonly artifactStorage: ModelArtifactStorage,
        private readonly downloadTaskManager: DownloadTaskManager,
        private readonly configProvider: ConfigProvider,
    ) {}

    /**
     * Download a model bundle for the given capability.
     *
     * If the model already exists locally the existing URI is returned immediately;
     * otherwise the download (with checksum verification) is started in the
     * background while this method returns.  The returned `DownloadTaskExecutor`
     * is already running – callers may subscribe to its `state$`, `progress$` and
     * `error$` streams to follow progress or await `executor.start()` themselves.
     */
    public async download(capability: string, localization?: string): Promise<DownloadTaskExecutor> {
        const config = await this.getConfig(capability, localization);

        if (this.artifactStorage.hasAllFiles(config)) {
            this.logger.debug(`Model ${config.capability} (${config.id}) already exists`);

            const completedExecutor = DownloadTaskExecutor.createCompleted(
                config.capability,
                config,
                this.logger,
                this.artifactStorage,
                new ChecksumVerifier(),
            );

            return completedExecutor;
        }

        const queueItem = await this.downloadTaskManager.add(config.capability, localization);
        const executor = this.downloadTaskManager.getOrCreateExecutor(queueItem, config);

        executor.start().catch(() => {
            // Rejection is intentional and will be handled by the caller.
        });

        return executor;
    }

    /**
     * Downloads the model bundle if needed and resolves once every file is on
     * disk. Unlike download(), the returned executor is guaranteed completed
     * (or the promise rejects), so callers can read artifacts immediately.
     */
    public async ensureDownloaded(capability: string, localization?: string): Promise<DownloadTaskExecutor> {
        const executor = await this.download(capability, localization);
        await this.waitForExecutor(executor);
        return executor;
    }

    /**
     * Resolves a bundle artifact by role (e.g. 'config' for the model
     * configuration, 'encoder' for a multi-program ExecuTorch bundle). The
     * artifact reads its URI and text lazily from disk; an absent role throws
     * from the storage.
     */
    public async getArtifact(capability: string, role: InferenceModelFileRole): Promise<ModelArtifact> {
        const config = await this.configProvider.getConfig(capability);
        return this.artifactStorage.getArtifact(config, role);
    }

    public async getConfig(key: string, appLanguage?: string): Promise<ModelConfig> {
        return this.configProvider.getConfig(key, appLanguage);
    }

    public async getConfigs(appLanguage?: string): Promise<Record<string, ModelConfig>> {
        return this.configProvider.getConfigs(appLanguage);
    }

    public async isModelDownloaded(capability: string, appLanguage?: string): Promise<boolean> {
        const config = await this.getConfig(capability, appLanguage);
        return this.artifactStorage.hasAllFiles(config);
    }

    public async getLocalPath(capability: string, _version?: string): Promise<string | undefined> {
        // Try the in-flight download first
        const download = this.downloadTaskManager.getActiveDownload(capability);
        if (download) {
            const file = this.artifactStorage.getFileByRole(download.config, 'model');
            if (file != null) {
                return this.artifactStorage.getUri(download.config, file);
            }
        }

        // Fallback: check if model files exist on disk without an active session
        const config = await this.configProvider.getConfig(capability);
        if (this.artifactStorage.hasAllFiles(config)) {
            const file = this.artifactStorage.getFileByRole(config, 'model');
            if (file != null) {
                return this.artifactStorage.getUri(config, file);
            }
        }

        return undefined;
    }

    public async getTotalSize(appLanguage?: string): Promise<number> {
        return this.configProvider.getTotalSize(appLanguage);
    }

    private waitForExecutor(executor: DownloadTaskExecutor): Promise<void> {
        const terminalError = (state: DownloadState): InferenceModelDownloaderException =>
            new InferenceModelDownloaderException(`Model download ended with state ${state}`);

        return new Promise<void>((resolve, reject) => {
            const settle = (state: DownloadState): void => {
                if (state === DownloadState.Completed) {
                    unsubscribe();
                    resolve();
                } else if (state === DownloadState.Failed || state === DownloadState.Cancelled) {
                    unsubscribe();
                    reject(terminalError(state));
                }
            };
            const unsubscribe = executor.state$.onChange(({ value }) => {
                settle(value);
            });
            // the download may have completed between download() and this subscription
            settle(executor.state$.get());
        });
    }
}

Container.register(Downloader, () => {
    const appConfig = Container.get(AppConfig);
    const logger = Container.get(AppLogger);

    return new Downloader(
        logger,
        new ModelArtifactStorage(logger, appConfig),
        new DownloadTaskManager(
            logger,
            // lazy: the ORM is not ready while the boot graph resolves
            // (same constraint as the TherapistRepository accessor in AppStartup)
            () => Database.getEntityManager().getRepository(DownloadQueue),
            new ChecksumVerifier(),
            new ModelArtifactStorage(logger, appConfig),
        ),
        new ConfigProvider(logger),
    );
});
