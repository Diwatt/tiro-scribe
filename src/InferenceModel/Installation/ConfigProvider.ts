/**
 * ConfigProvider – Dedicated service for retrieving and managing inference model configurations.
 * Single Responsibility: Fetch model configurations from the API.
 */

import type { ModelConfig } from '@/Api';
import { InferenceModelClient } from '@/Api';
import { ApiClientRegistry } from '@/Api/ApiClientRegistry';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ApiClientException, InferenceModelDownloaderException } from '@/Exception';

enum ErrorCodes {
    UnknownCapability = 'UNKNOWN_CAPABILITY',
    UnknownVariant = 'UNKNOWN_VARIANT',
}

export class ConfigProvider {
    public constructor(
        private readonly logger: AppLogger,
        private readonly inferenceModels: InferenceModelClient,
    ) {}

    /**
     * Get a single model configuration by capability key.
     * @param key - Capability identifier (e.g., 'speaker_id')
     * @param appLanguage - Optional language filter
     * @param variantId - Optional catalogue variant id the caller runs (the selected ASR engine)
     * @throws {ApiClientException} If capability is unknown
     * @throws {InferenceModelDownloaderException} If API request fails
     */
    public async getConfig(key: string, appLanguage?: string, variantId?: string): Promise<ModelConfig> {
        try {
            const resolved =
                variantId == null
                    ? await this.inferenceModels.getInferenceModels(appLanguage)
                    : await this.inferenceModels.getInferenceModels(appLanguage, variantId);
            if (!resolved || typeof resolved !== 'object') {
                throw new ApiClientException('Configs unavailable or not an object', ErrorCodes.UnknownCapability);
            }
            const one = resolved[key];
            if (one == null) {
                throw new ApiClientException(`Unknown capability: ${key}`, ErrorCodes.UnknownCapability);
            }
            if (variantId != null && one.id !== variantId) {
                throw new ApiClientException(
                    `Model variant ${variantId} is not available for capability ${key}`,
                    ErrorCodes.UnknownVariant,
                );
            }
            return one;
        } catch (error) {
            this.logger.warn('[ConfigProvider] getConfig failed', {
                key,
                error: error instanceof Error ? error.message : String(error),
            });
            throw new InferenceModelDownloaderException(
                error instanceof Error
                    ? error.message
                    : 'Model configs unavailable. Please check your connection and retry.',
                error instanceof Error ? error : new Error(String(error)),
            );
        }
    }

    /**
     * Get all model configurations.
     * @param appLanguage - Optional language filter
     * @throws {InferenceModelDownloaderException} If API request fails
     */
    public async getConfigs(appLanguage?: string): Promise<Record<string, ModelConfig>> {
        try {
            const configs = await this.inferenceModels.getInferenceModels(appLanguage);
            if (!configs || typeof configs !== 'object') {
                return {};
            }
            return configs;
        } catch (error) {
            this.logger.warn('[ConfigProvider] getInferenceModels failed', {
                error: error instanceof Error ? error.message : String(error),
            });
            throw new InferenceModelDownloaderException(
                error instanceof Error
                    ? error.message
                    : 'Model configs unavailable. Please check your connection and retry.',
                error instanceof Error ? error : new Error(String(error)),
            );
        }
    }

    /**
     * Calculate total size of all model configurations.
     * @param appLanguage - Optional language filter
     */
    public async getTotalSize(appLanguage?: string): Promise<number> {
        const configs = await this.getConfigs(appLanguage);
        let totalSize = 0;

        for (const config of Object.values(configs)) {
            if (Array.isArray(config.files) && config.files.length > 0) {
                for (const file of config.files) {
                    const size = typeof file.sizeBytes === 'number' ? file.sizeBytes : 0;
                    totalSize += size;
                }
            }
        }

        return totalSize;
    }
}

Container.register(
    ConfigProvider,
    () =>
        new ConfigProvider(
            Container.get(AppLogger),
            Container.get(ApiClientRegistry).get(InferenceModelClient),
        ),
);
