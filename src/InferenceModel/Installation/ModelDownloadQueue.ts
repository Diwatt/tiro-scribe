import type { ModelConfig } from '@/Api';
import type { AppLogger } from '@/Core/AppLogger';
import { ModelDownloadTask } from '@/Entity/ModelDownloadTask';
import { ModelDownloadTaskStatus } from '@/Entity/Value/ModelDownloadTaskStatus';
import { InferenceModelDownloaderException } from '@/Exception';
import type { ModelDownloadTaskRepository } from '@/Repository/ModelDownloadTaskRepository';
import type { ChecksumVerifier } from './ChecksumVerifier';
import type { ModelArtifactStorage } from './ModelArtifactStorage';
import { ModelDownload } from './ModelDownload';
import type { ModelInstallationAnnouncer } from './ModelInstallationAnnouncer';

/**
 * ModelDownloadQueue – Tracks active download sessions.
 * Persists queue entries via ModelDownloadTaskRepository and caches one download
 * per capability while its download runs.
 */
export class ModelDownloadQueue {
    private readonly activeDownloads: Map<string, ModelDownload> = new Map();

    /** The repository provider stays lazy: the ORM only exists after the vault
     * unlock, while this manager is built with the boot graph. */
    public constructor(
        private readonly logger: AppLogger,
        private readonly repositoryProvider: () => ModelDownloadTaskRepository,
        private readonly checksumVerifier: ChecksumVerifier,
        private readonly artifactStorage: ModelArtifactStorage,
        private readonly installationAnnouncer: ModelInstallationAnnouncer,
    ) {}

    /**
     * Add a new download task to the queue.
     */
    public async add(capability: string, language?: string, maxRetries = 3): Promise<ModelDownloadTask> {
        try {
            // Validate inputs
            if (!capability || capability.trim() === '') {
                throw new InferenceModelDownloaderException('Capability is required');
            }

            if (language?.trim() === '') {
                throw new InferenceModelDownloaderException('Language cannot be empty string');
            }

            // Create ModelDownloadTask entity with minimal required properties
            const downloadEntity = new ModelDownloadTask({
                capability,
                language: language || '',
                maxRetries,
                status: ModelDownloadTaskStatus.Pending,
                progressPercent: 0,
                nbRetries: 0,
                filePath: '',
                errorMessage: '',
                metadata: {},
            });

            // Save to database
            await this.repositoryProvider().persist(downloadEntity);

            this.logger.debug(`Added download task to queue: ${downloadEntity.getUuid()} for ${capability}`);
            return downloadEntity;
        } catch (error) {
            this.logger.error(`Failed to add download task to queue: ${capability}`, error);
            throw new InferenceModelDownloaderException(
                `Failed to add download task for capability: ${capability}`,
                error instanceof Error ? error : undefined,
            );
        }
    }

    /** The in-flight download of a capability, or one exact variant when named. */
    /** A download already Completed over a throwaway queue entry: a bundle
     * already on disk answers without touching the repository. */
    public createCompletedDownload(config: ModelConfig): ModelDownload {
        return ModelDownload.createCompleted(
            config.capability,
            config,
            this.logger,
            this.artifactStorage,
            this.checksumVerifier,
            this.installationAnnouncer,
        );
    }

    public getActiveDownload(capability: string, variantId?: string): ModelDownload | null {
        if (variantId != null) {
            const download = this.activeDownloads.get(variantId);
            return download?.config.capability === capability ? download : null;
        }
        for (const download of this.activeDownloads.values()) {
            if (download.capability === capability) {
                return download;
            }
        }

        return null;
    }

    public getOrCreateDownload(queueEntity: ModelDownloadTask, config: ModelConfig): ModelDownload {
        const existing = this.activeDownloads.get(config.id);
        if (existing) {
            this.logger.debug(`Download already exists for model ${config.id}`);
            return existing;
        }

        const download = new ModelDownload(
            this.logger,
            queueEntity,
            config,
            this.checksumVerifier,
            this.artifactStorage,
            this.installationAnnouncer,
        );
        this.activeDownloads.set(config.id, download);
        this.logger.debug(`Created download for model ${config.id}`);

        return download;
    }
}
