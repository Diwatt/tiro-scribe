import type { ModelConfig } from '@/Api';
import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { CatalogCache } from './CatalogCache';
import { ConfigProvider } from './ConfigProvider';
import { DownloadNetworkAuthorizer } from './DownloadNetworkAuthorizer';
import { ModelArtifactStorage } from './ModelArtifactStorage';

/**
 * ModelConfigResolver - the one place a capability turns into its config: the
 * local catalogue first, the network only when the entry misses. The language is
 * resolved here once, so the cache key a write uses is exactly the one a later
 * read uses. Every write goes through markAsInstalled, so a newer remote version
 * whose files are not downloaded yet never evicts the working offline entry.
 */
export class ModelConfigResolver {
    public constructor(
        private readonly artifactStorage: ModelArtifactStorage,
        private readonly catalogCache: CatalogCache,
        private readonly configProvider: ConfigProvider,
        private readonly networkAuthorizer: DownloadNetworkAuthorizer,
        private readonly localization: Localization,
    ) {}

    /** The installed config for this capability, or null when the local entry is
     * missing or its files are not all on disk. Never touches the network. */
    public async findInstalled(capability: string, appLanguage?: string): Promise<ModelConfig | null> {
        const cached = await this.catalogCache.read(capability, this.getLanguage(appLanguage));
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
            const config = await this.configProvider.getConfig(capability, language);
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
     * skipped while any file is missing, so an incomplete bundle never becomes
     * the offline entry and a newer remote version never evicts the working one. */
    public async markAsInstalled(config: ModelConfig, appLanguage?: string): Promise<void> {
        if (!this.artifactStorage.hasAllFiles(config)) {
            return;
        }
        await this.catalogCache.write(config, this.getLanguage(appLanguage));
    }

    /** Best-effort refresh of an installed capability: offline keeps the cache
     * without any network attempt. */
    public async refreshInstalled(capability: string, appLanguage?: string): Promise<void> {
        const language = this.getLanguage(appLanguage);
        try {
            await this.networkAuthorizer.assertOnline();
            const fresh = await this.configProvider.getConfig(capability, language);
            await this.markAsInstalled(fresh, language);
        } catch {
            // offline or API failure: the installed cache keeps working
        }
    }

    /** The last working entry first, the network only when it misses. */
    public async resolve(capability: string, appLanguage?: string): Promise<ModelConfig> {
        const language = this.getLanguage(appLanguage);
        const cached = await this.catalogCache.read(capability, language);
        if (cached !== null) {
            return cached;
        }

        return this.configProvider.getConfig(capability, language);
    }

    /** Offline is refused before the fetch: a structured refusal, not a bare
     * network error, and no waiting on a dead connection. */
    public async resolveOverNetwork(capability: string, appLanguage?: string): Promise<ModelConfig> {
        const language = this.getLanguage(appLanguage);
        await this.networkAuthorizer.assertOnline();

        return this.configProvider.getConfig(capability, language);
    }
}

Container.register(
    ModelConfigResolver,
    () =>
        new ModelConfigResolver(
            Container.get(ModelArtifactStorage),
            Container.get(CatalogCache),
            Container.get(ConfigProvider),
            Container.get(DownloadNetworkAuthorizer),
            Container.get(Localization),
        ),
);
