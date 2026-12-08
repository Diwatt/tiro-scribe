import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { InferenceModelDownloaderException, ModelDownloadBlockedException } from '@/Exception';
import type { ModelConfig } from '../../Api';
import { DownloadQueueRepository } from '../../Repository';
import { ChecksumVerifier } from './ChecksumVerifier';
import { ConfigProvider } from './ConfigProvider';
import { DownloadNetworkAuthorizer } from './DownloadNetworkAuthorizer';
import { DownloadState } from './Value/DownloadState';
import type { ModelArtifact } from './Value/ModelArtifact';
import type { InferenceModelFileRole } from './ModelArtifactStorage';
import { ModelArtifactStorage } from './ModelArtifactStorage';
import { ModelDownload } from './ModelDownload';
import { ModelDownloadQueue } from './ModelDownloadQueue';
import { ModelInstallationAnnouncer } from './ModelInstallationAnnouncer';

// Re-export types from Api
export type { ModelConfig } from '../../Api';

export class Downloader {
    public constructor(
        private readonly logger: AppLogger,
        private readonly artifactStorage: ModelArtifactStorage,
        private readonly downloadTaskManager: ModelDownloadQueue,
        private readonly configProvider: ConfigProvider,
        private readonly networkAuthorizer: DownloadNetworkAuthorizer,
        // SAFETY: default is a live feed with no subscribers - a notify is then a no-op
        private readonly installationAnnouncer: ModelInstallationAnnouncer = new ModelInstallationAnnouncer(),
        private readonly checksumVerifier: ChecksumVerifier,
    ) {}

    /**
     * Download a model bundle for the given capability.
     *
     * If the model already exists locally the existing URI is returned immediately;
     * otherwise the download (with checksum verification) is started in the
     * background while this method returns.  The returned `ModelDownload`
     * is already running – callers may subscribe to its `state$`, `progress$` and
     * `error$` streams to follow progress or await `download.start()` themselves.
     */
    public async download(capability: string, localization?: string): Promise<ModelDownload> {
        const config = await this.getConfig(capability, localization);

        if (this.artifactStorage.hasAllFiles(config)) {
            this.logger.debug(`Model ${config.capability} (${config.id}) already exists`);

            const completedDownload = ModelDownload.createCompleted(
                config.capability,
                config,
                this.logger,
                this.artifactStorage,
                this.checksumVerifier,
                this.installationAnnouncer,
            );

            return completedDownload;
        }

        // the authorizer refuses before the queue repository is touched: no phantom
        // pending entry for a download that may not start
        await this.networkAuthorizer.assertDownloadAllowed();
        const queueItem = await this.downloadTaskManager.add(config.capability, localization);
        const download = this.downloadTaskManager.getOrCreateDownload(queueItem, config);

        download.start().catch(() => {
            // Rejection is intentional and will be handled by the caller.
        });

        return download;
    }

    /**
     * Downloads the model bundle if needed and resolves once every file is on
     * disk. Unlike download(), the returned download is guaranteed completed
     * (or the promise rejects), so callers can read artifacts immediately.
     */
    public async ensureDownloaded(capability: string, localization?: string): Promise<ModelDownload> {
        const download = await this.download(capability, localization);
        await this.waitForDownload(download);
        return download;
    }

    /** Re-checksums every installed file of the capability against its install
     * hash: true when the bundle reads back corrupted. Files absent from disk
     * are ignored - their absence is the standard download path's business, not
     * corruption. Never runs on a healthy load: the checksums are read only
     * after a failed load. */
    public async isBundleCorrupted(capability: string): Promise<boolean> {
        const config = await this.getConfig(capability);
        for (const file of config.files) {
            const local = this.artifactStorage.getFile(config, file);
            try {
                if (local.exists) {
                    await this.checksumVerifier.verify(local, file.hash);
                }
            } catch (error: unknown) {
                this.logger.warn('[Downloader] checksum mismatch on an installed artifact', {
                    capability,
                    configId: config.id,
                    message: error instanceof Error ? error.message : String(error),
                });

                return true;
            }
        }

        return false;
    }

    /** Erases the capability's whole bundle and hands the re-download to the
     * queue: same file, same rules, same installation feed at the end (the
     * pipeline wakes when the fresh model lands). An in-flight download is
     * reused instead of queued twice. */
    public async reinstall(capability: string): Promise<void> {
        const active = this.downloadTaskManager.getActiveDownload(capability);
        if (active != null) {
            this.logger.debug(`[Downloader] reusing the in-flight download for ${capability}`);

            return;
        }

        const config = await this.getConfig(capability);
        try {
            await this.networkAuthorizer.assertDownloadAllowed();
        } catch (error) {
            if (!(error instanceof ModelDownloadBlockedException)) {
                throw error;
            }
            // the corrupted files stay on disk: the next failed load re-runs
            // the checksum path and retries the reinstall on unmetered network
            this.logger.info('[Downloader] reinstall deferred until the network policy allows downloads', {
                capability,
                refusal: error.refusal,
            });

            return;
        }
        for (const file of config.files) {
            this.artifactStorage.erase(config, file);
        }
        await this.download(capability);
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

    public async getLocalPath(capability: string, _version?: string): Promise<string | null> {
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

        return null;
    }

    public async getTotalSize(appLanguage?: string): Promise<number> {
        return this.configProvider.getTotalSize(appLanguage);
    }

    /** Waits for the download to reach a terminal state: Completed
     * resolves, Failed and Cancelled reject. The wait reads the current state
     * before subscribing - the download may have completed between download()
     * and this wait. */
    private waitForDownload(download: ModelDownload): Promise<void> {
        return new Promise<void>((resolve, reject) => {
            const close = (state: DownloadState): void => {
                if (state === DownloadState.Completed) {
                    resolve();
                } else if (state === DownloadState.Failed || state === DownloadState.Cancelled) {
                    reject(new InferenceModelDownloaderException(`Model download ended with state ${state}`));
                } else {
                    return;
                }
                unsubscribe();
            };
            const unsubscribe = download.state$.onChange(({ value }) => close(value));
            close(download.state$.get());
        });
    }
}

Container.register(Downloader, () => {
    const _appConfig = Container.get(AppConfig);
    const logger = Container.get(AppLogger);
    const artifactStorage = Container.get(ModelArtifactStorage);
    const checksumVerifier = Container.get(ChecksumVerifier);

    return new Downloader(
        logger,
        artifactStorage,
        new ModelDownloadQueue(
            logger,
            // lazy: the ORM is not ready while the boot graph resolves
            // (same constraint as the TherapistRepository accessor in AppStartup)
            () => Container.get(DownloadQueueRepository),
            checksumVerifier,
            artifactStorage,
            Container.get(ModelInstallationAnnouncer),
        ),
        new ConfigProvider(logger),
        Container.get(DownloadNetworkAuthorizer),
        Container.get(ModelInstallationAnnouncer),
        checksumVerifier,
    );
});
