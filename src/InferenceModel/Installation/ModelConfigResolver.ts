import type { ModelConfig } from '@/Api';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ModelUnavailableException } from '@/Exception';
import { Localization } from '@/Localization';
import { AsrEngineSetting } from '../Asr/AsrEngineSetting';
import { AsrEngineKind } from '../Asr/Contract/AsrEngineKind';
import { AsrEngineProfile } from '../Asr/Contract/AsrEngineProfile';
import { CatalogueCache } from './CatalogueCache';
import { ConfigProvider } from './ConfigProvider';
import { DownloadNetworkAuthorizer } from './DownloadNetworkAuthorizer';
import { ModelArtifactStorage } from './ModelArtifactStorage';
import { ModelVariantContract } from './ModelVariantContract';

/**
 * ModelConfigResolver - the one place a capability turns into its config: the
 * local catalogue first, the network only when the entry misses. The language is
 * resolved here once, so the cache key a write uses is exactly the one a later
 * read uses. Every write goes through markAsInstalled, so a newer remote version
 * whose files are not downloaded yet never evicts the working offline entry. The
 * ASR engine choice selects the catalogue variant and gives each engine its own
 * cache entry, so a DevConsole switch never serves the other engine's config.
 * Every cached entry is checked against the variant contract of this build: a
 * stale variant is invalidated and refreshed instead of being served.
 */
export class ModelConfigResolver {
    public constructor(
        private readonly logger: AppLogger,
        private readonly artifactStorage: ModelArtifactStorage,
        private readonly catalogueCache: CatalogueCache,
        private readonly configProvider: ConfigProvider,
        private readonly networkAuthorizer: DownloadNetworkAuthorizer,
        private readonly localization: Localization,
        private readonly asrEngineSetting: AsrEngineSetting,
    ) {}

    /** The installed config for this capability, or null when the local entry is
     * missing, stale or its files are not all on disk. Never touches the network. */
    public async findInstalled(capability: string, appLanguage?: string): Promise<ModelConfig | null> {
        const language = this.getLanguage(appLanguage);
        const cached = await this.readContractEntry(capability, language);
        if (cached === null || !this.artifactStorage.hasAllFiles(cached)) {
            return null;
        }

        return cached;
    }

    /** The language a capability resolves for: the caller's when it knows it, the
     * session locale otherwise - the same value every read and write uses. */
    public getLanguage(appLanguage?: string): string {
        return appLanguage ?? this.localization.getLocale();
    }

    /** Whether the capability is usable now: the installed entry first, the
     * network when the local one is missing. A bundle already on disk primes the
     * catalogue on the way, so the first online boot makes the next one offline.
     * Never throws. */
    public async isInstalled(capability: string, appLanguage?: string): Promise<boolean> {
        const language = this.getLanguage(appLanguage);
        if ((await this.findInstalled(capability, language)) !== null) {
            return true;
        }
        try {
            const config = await this.fetchConfig(capability, language);
            if (!this.artifactStorage.hasAllFiles(config)) {
                return false;
            }
            await this.markAsInstalled(config, language);

            return true;
        } catch {
            // no cache and no network: the model is not usable right now
            return false;
        }
    }

    /** Writes the catalogue entry for an installed capability. The write is
     * skipped while any file is missing or the variant left the contract, so an
     * incomplete or incompatible bundle never becomes the offline entry. */
    public async markAsInstalled(config: ModelConfig, appLanguage?: string): Promise<void> {
        if (!ModelVariantContract.isCompatible(config)) {
            this.logger.warn('[ModelConfigResolver] catalogue entry outside the variant contract, not cached', {
                capability: config.capability,
                variantId: config.id,
            });

            return;
        }
        if (!this.artifactStorage.hasAllFiles(config)) {
            return;
        }
        const language = this.getLanguage(appLanguage);
        const cacheKey = this.getCacheKeyOfConfig(config);
        if (cacheKey === config.capability) {
            await this.catalogueCache.write(config, language);

            return;
        }
        await this.catalogueCache.write(config, language, cacheKey);
    }

    /** Best-effort refresh of an installed capability: offline keeps the cache
     * without any network attempt. */
    public async refreshInstalled(capability: string, appLanguage?: string): Promise<void> {
        const language = this.getLanguage(appLanguage);
        try {
            await this.networkAuthorizer.assertOnline();
            const fresh = await this.fetchConfig(capability, language);
            await this.markAsInstalled(fresh, language);
        } catch {
            // offline or API failure: the installed cache keeps working
        }
    }

    /** The last working entry first, the network only when it misses. */
    public async resolve(capability: string, appLanguage?: string): Promise<ModelConfig> {
        const language = this.getLanguage(appLanguage);
        const cached = await this.readContractEntry(capability, language);
        if (cached !== null) {
            return cached;
        }

        return this.fetchConfig(capability, language);
    }

    /** Offline is refused before the fetch: a structured refusal, not a bare
     * network error, and no waiting on a dead connection. */
    public async resolveOverNetwork(capability: string, appLanguage?: string): Promise<ModelConfig> {
        const language = this.getLanguage(appLanguage);
        await this.networkAuthorizer.assertOnline();

        return this.fetchConfig(capability, language);
    }

    /** The catalogue variant the active ASR engine runs, null for other capabilities. */
    private getVariantId(capability: string): string | null {
        if (capability !== AsrEngineProfile.CAPABILITY) {
            return null;
        }

        return AsrEngineProfile.getProfile(this.asrEngineSetting.getKind()).catalogueVariantId;
    }

    /** One cache entry per ASR engine: the historical Whisper key stays the bare
     * capability so existing installed bundles survive the upgrade offline. */
    private getCacheKey(capability: string): string {
        if (capability !== AsrEngineProfile.CAPABILITY) {
            return capability;
        }
        const profile = AsrEngineProfile.getProfile(this.asrEngineSetting.getKind());

        return profile.kind === AsrEngineKind.Whisper ? capability : `${capability}-${profile.kind}`;
    }

    /** The write key follows the written config's variant, not the current choice. */
    private getCacheKeyOfConfig(config: ModelConfig): string {
        if (config.capability !== AsrEngineProfile.CAPABILITY) {
            return config.capability;
        }
        const profile = AsrEngineProfile.fromCatalogueVariantId(config.id);
        if (profile == null || profile.kind === AsrEngineKind.Whisper) {
            return config.capability;
        }

        return `${config.capability}-${profile.kind}`;
    }

    private async fetchConfig(capability: string, language: string): Promise<ModelConfig> {
        const variantId = this.getVariantId(capability);
        const config =
            variantId == null
                ? await this.configProvider.getConfig(capability, language)
                : await this.configProvider.getConfig(capability, language, variantId);
        if (!ModelVariantContract.isCompatible(config)) {
            throw new ModelUnavailableException(
                `The ${capability} catalogue serves ${config.id}, outside the variant contract of this build`,
                undefined,
                capability,
            );
        }

        return config;
    }

    /** Reads the cached entry and drops it when its variant left the contract of
     * this build: an incompatible artifact is never handed to a model. */
    private async readContractEntry(capability: string, language: string): Promise<ModelConfig | null> {
        const cacheKey = this.getCacheKey(capability);
        const cached = await this.catalogueCache.read(cacheKey, language);
        if (cached === null || ModelVariantContract.isCompatible(cached)) {
            return cached;
        }
        this.logger.warn('[ModelConfigResolver] stale catalogue entry rejected', {
            capability,
            cachedVariantId: cached.id,
            expectedVariantId: ModelVariantContract.getExpectedVariantId(capability) ?? '',
        });
        this.catalogueCache.invalidate(cacheKey, language);

        return null;
    }
}

Container.register(
    ModelConfigResolver,
    () =>
        new ModelConfigResolver(
            Container.get(AppLogger),
            Container.get(ModelArtifactStorage),
            Container.get(CatalogueCache),
            Container.get(ConfigProvider),
            Container.get(DownloadNetworkAuthorizer),
            Container.get(Localization),
            Container.get(AsrEngineSetting),
        ),
);
