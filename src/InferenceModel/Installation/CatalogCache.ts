import { File, Paths } from 'expo-file-system';
import { z } from 'zod';
import type { ModelConfig } from '@/Api';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { FileEraser } from '@/Core/FileEraser';

/**
 * CatalogCache - the local copy of the last working catalogue entry: one JSON
 * file per capability and language, format and I/O in one place. An absent,
 * corrupt or unknown-version file reads as a miss, and a failed write never
 * interrupts the download that triggered it.
 */
export class CatalogCache {
    public static readonly FORMAT_VERSION = 1;

    private static readonly DIRECTORY = 'models/catalog';

    /** Only the fields the cache itself relies on are re-checked: the payload was
     * written from an API-validated config, so an extra field is not a miss. */
    private static readonly SCHEMA = z.object({
        formatVersion: z.literal(CatalogCache.FORMAT_VERSION),
        config: z.looseObject({
            capability: z.string().min(1),
            id: z.string().min(1),
            files: z.array(z.looseObject({ url: z.string().min(1) })).min(1),
        }),
    });

    public constructor(private readonly logger: AppLogger) {}

    /** Drops one entry so a stale variant the contract rejects never comes back. */
    public invalidate(key: string, appLanguage?: string): void {
        try {
            FileEraser.eraseIfPresent(CatalogCache.getFile(key, appLanguage));
        } catch (error: unknown) {
            this.logger.warn('[CatalogCache] catalogue cache invalidate failed', {
                key,
                message: error instanceof Error ? error.message : String(error),
            });
        }
    }

    /** The last working entry for this capability, or null on a miss. */
    public async read(key: string, appLanguage?: string): Promise<ModelConfig | null> {
        try {
            const file = CatalogCache.getFile(key, appLanguage);
            if (!file.exists) {
                return null;
            }
            const parsed = CatalogCache.SCHEMA.parse(JSON.parse(await file.text()));

            // the payload was written from an API-validated config: the schema
            // re-checks only what the cache reads, every other field travels as is
            return parsed.config as unknown as ModelConfig;
        } catch (error: unknown) {
            this.logger.debug('[CatalogCache] catalogue cache miss', {
                key,
                appLanguage: appLanguage ?? '',
                message: error instanceof Error ? error.message : String(error),
            });

            return null;
        }
    }

    /** Persists the entry once its files are on disk; the key defaults to the
     * capability and a variant-aware caller passes its own key. */
    public async write(config: ModelConfig, appLanguage?: string, key: string = config.capability): Promise<void> {
        try {
            const file = CatalogCache.getFile(key, appLanguage);
            file.parentDirectory.create({ intermediates: true, idempotent: true });
            await file.write(JSON.stringify({ formatVersion: CatalogCache.FORMAT_VERSION, config }));
        } catch (error: unknown) {
            this.logger.warn('[CatalogCache] catalogue cache write failed', {
                key,
                message: error instanceof Error ? error.message : String(error),
            });
        }
    }

    /** One file per capability and language: a language never overwrites another. */
    private static getFile(key: string, appLanguage?: string): File {
        const languageSuffix = appLanguage != null && appLanguage.length > 0 ? `-${appLanguage}` : '';

        return new File(Paths.document, CatalogCache.DIRECTORY, `${key}${languageSuffix}.json`);
    }
}

Container.register(CatalogCache, () => new CatalogCache(Container.get(AppLogger)));
