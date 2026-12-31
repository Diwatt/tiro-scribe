import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { InferenceModelDownloaderException, ModelDownloadBlockedException } from '@/Exception';
import type { ModelConfig } from '../../Api';
import { ModelDownloadTaskRepository } from '../../Repository';
import { ChecksumVerifier } from './ChecksumVerifier';
import { DownloadNetworkAuthorizer } from './DownloadNetworkAuthorizer';
import type { InferenceModelFileRole } from './ModelArtifactStorage';
import { ModelArtifactStorage } from './ModelArtifactStorage';
import { ModelConfigResolver } from './ModelConfigResolver';
import { ModelDownload } from './ModelDownload';
import { ModelDownloadQueue } from './ModelDownloadQueue';
import { ModelInstallationAnnouncer } from './ModelInstallationAnnouncer';
import { IntegrityChecker } from './IntegrityChecker';
import { DownloadState } from './Value/DownloadState';
import type { ModelArtifact } from './Value/ModelArtifact';

// Re-export types from Api
export type { ModelConfig } from '../../Api';

/**
 * Downloader - the bundle lifecycle: hand an installed model back at once, or
 * queue the download, follow it to completion and keep the local catalogue in
 * step. Resolution, persistence rules and checksums belong to their own actors.
 */
export class Downloader {
    public constructor(
        private readonly logger: AppLogger,
        private readonly artifactStorage: ModelArtifactStorage,
        private readonly downloadTaskManager: ModelDownloadQueue,
        private readonly configResolver: ModelConfigResolver,
        private readonly integrity: IntegrityChecker,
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
        const installed = await this.configResolver.findInstalled(capability, localization);
        if (installed !== null) {
            void this.configResolver.refreshInstalled(capability, localization);

            return this.createCompletedDownload(installed);
        }

        const config = await this.configResolver.resolveOverNetwork(capability, localization);
        if (this.artifactStorage.hasAllFiles(config)) {
            await this.configResolver.markAsInstalled(config, localization);

            return this.createCompletedDownload(config);
        }

        // the authorizer refuses before the queue repository is touched: no phantom
        // pending entry for a download that may not start
        await this.networkAuthorizer.assertDownloadAllowed();
        const queueItem = await this.downloadTaskManager.add(config.capability, this.configResolver.getLanguage(localization));
        const download = this.downloadTaskManager.getOrCreateDownload(queueItem, config);

        download
            .start()
            .then(async () => {
                await this.configResolver.markAsInstalled(config, localization);
            })
            .catch(() => {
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
        await this.configResolver.markAsInstalled(download.config, localization);

        return download;
    }

    /**
     * Resolves a bundle artifact by role (e.g. 'config' for the model
     * configuration, 'encoder' for a multi-program ExecuTorch bundle). The
     * artifact reads its URI and text lazily from disk; an absent role throws
     * from the storage.
     */
    public async getArtifact(capability: string, role: InferenceModelFileRole): Promise<ModelArtifact> {
        const config = await this.configResolver.resolve(capability);
        return this.artifactStorage.getArtifact(config, role);
    }

    public async getLocalPath(capability: string): Promise<string | null> {
        // An in-flight download answers from its own config: its files are still landing
        const active = this.downloadTaskManager.getActiveDownload(capability);
        if (active != null) {
            return this.getModelUri(active.config);
        }

        const config = await this.configResolver.resolve(capability);
        if (!this.artifactStorage.hasAllFiles(config)) {
            return null;
        }

        return this.getModelUri(config);
    }

    /** Retries a failed download once the network policy allows it, then caches the installed bundle. */
    public async retryDownload(download: ModelDownload, localization?: string): Promise<void> {
        await this.networkAuthorizer.assertDownloadAllowed();
        await download.start();
        await this.configResolver.markAsInstalled(download.config, localization);
    }

    /** Verifies the installed bundle and, when it reads back corrupted, erases it
     * and hands the re-download to the queue: same file, same rules, same
     * installation feed at the end (the pipeline wakes when the fresh model
     * lands). Answers whether a repair was started. */
    // ast-grep-ignore: boolean-method-prefix — a command reporting whether it repaired, not a predicate
    public async repairIfCorrupted(capability: string, localization?: string): Promise<boolean> {
        if (!(await this.integrity.isBundleCorrupted(capability))) {
            return false;
        }
        await this.reinstall(capability, localization);

        return true;
    }

    private createCompletedDownload(config: ModelConfig): ModelDownload {
        this.logger.debug(`Model ${config.capability} (${config.id}) already exists`);

        return ModelDownload.createCompleted(
            config.capability,
            config,
            this.logger,
            this.artifactStorage,
            this.checksumVerifier,
            this.installationAnnouncer,
        );
    }

    private getModelUri(config: ModelConfig): string | null {
        const file = this.artifactStorage.getFileByRole(config, 'model');

        return file != null ? this.artifactStorage.getUri(config, file) : null;
    }

    /** An in-flight download is reused instead of queued twice; the corrupted
     * files stay on disk while the policy refuses, so the next failed load
     * re-runs the checksum path on unmetered network. */
    private async reinstall(capability: string, localization?: string): Promise<void> {
        const config = await this.configResolver.resolve(capability, localization);
        const active = this.downloadTaskManager.getActiveDownload(capability, config.id);
        if (active != null) {
            this.logger.debug(`[Downloader] reusing the in-flight download for ${capability}`);

            return;
        }
        try {
            await this.networkAuthorizer.assertDownloadAllowed();
        } catch (error) {
            if (!(error instanceof ModelDownloadBlockedException)) {
                throw error;
            }
            this.logger.info('[Downloader] reinstall deferred until the network policy allows downloads', {
                capability,
                refusal: error.refusal,
            });

            return;
        }
        for (const file of config.files) {
            this.artifactStorage.erase(config, file);
        }
        await this.download(capability, localization);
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
            () => Container.get(ModelDownloadTaskRepository),
            checksumVerifier,
            artifactStorage,
            Container.get(ModelInstallationAnnouncer),
        ),
        Container.get(ModelConfigResolver),
        Container.get(IntegrityChecker),
        Container.get(DownloadNetworkAuthorizer),
        Container.get(ModelInstallationAnnouncer),
        checksumVerifier,
    );
});
