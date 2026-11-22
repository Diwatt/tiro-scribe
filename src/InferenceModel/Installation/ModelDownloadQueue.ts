/**
 * ModelDownloadQueue – Tracks active download sessions.
 * Persists queue entries via DownloadQueueRepository and caches one executor
 * per capability while its download runs.
 */

import type { ModelConfig } from '@/Api';
import type { AppLogger } from '@/Core/AppLogger';
import { DownloadQueue } from '@/Entity/DownloadQueue';
import { DownloadQueueStatus } from '@/Entity/DownloadQueueStatus';
import { InferenceModelDownloaderException } from '@/Exception';
import type { DownloadQueueRepository } from '@/Repository/DownloadQueueRepository';
import type { ChecksumVerifier } from './ChecksumVerifier';
import { ModelInstallationFeed } from './ModelInstallationFeed';
import type { ModelArtifactStorage } from './ModelArtifactStorage';
import { ModelDownload } from './ModelDownload';

export class ModelDownloadQueue {
    private readonly activeDownloads: Map<string, ModelDownload> = new Map();

    /** The repository provider stays lazy: the ORM only exists after the vault
     * unlock, while this manager is built with the boot graph. */
    public constructor(
        private readonly logger: AppLogger,
        private readonly repositoryProvider: () => DownloadQueueRepository,
        private readonly checksumVerifier: ChecksumVerifier,
        private readonly artifactStorage: ModelArtifactStorage,
        private readonly installationFeed: ModelInstallationFeed,
    ) {}

    /**
     * Add a new download task to the queue.
     */
    public async add(capability: string, language?: string, maxRetries = 3): Promise<DownloadQueue> {
        try {
            // Validate inputs
            if (!capability || capability.trim() === '') {
                throw new InferenceModelDownloaderException('Capability is required');
            }

            if (language?.trim() === '') {
                throw new InferenceModelDownloaderException('Language cannot be empty string');
            }

            // Create DownloadQueue entity with minimal required properties
            const downloadEntity = new DownloadQueue({
                capability,
                language: language || '',
                maxRetries,
                status: DownloadQueueStatus.Pending,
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

    public getActiveDownload(capability: string): ModelDownload | undefined {
        return this.activeDownloads.get(capability);
    }

    public getOrCreateExecutor(queueEntity: DownloadQueue, config: ModelConfig): ModelDownload {
        // If an executor already exists for this capability, return it
        const existing = this.activeDownloads.get(queueEntity.capability);
        if (existing) {
            this.logger.debug(`Executor already exists for capability ${queueEntity.capability}`);
            return existing;
        }

        // Otherwise create and cache a new executor
        const executor = new ModelDownload(
            this.logger,
            queueEntity,
            config,
            this.checksumVerifier,
            this.artifactStorage,
            this.installationFeed,
        );
        this.activeDownloads.set(queueEntity.capability, executor);
        this.logger.debug(`Created download executor for capability ${queueEntity.capability}`);
        return executor;
    }
}
