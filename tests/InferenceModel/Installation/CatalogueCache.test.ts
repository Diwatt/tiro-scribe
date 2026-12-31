import { Directory, File, Paths } from 'expo-file-system';
import type { AppLogger } from '@/Core/AppLogger';
import { CatalogueCache } from '@/InferenceModel/Installation/CatalogueCache';
import type { ModelConfig } from '@/Api';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }) as unknown as AppLogger;

const makeConfig = (overrides: Partial<ModelConfig> = {}): ModelConfig => ({
    capability: 'vad',
    id: 'silero-vad-v5',
    version: '1.0.0',
    minAppVersion: '1.0.0',
    requirements: {},
    files: [{ url: 'https://models.example.com/vad/encoder.pte', hash: 'goodhash', sizeBytes: 16, role: 'model' }],
    ...overrides,
});

describe('CatalogueCache', () => {
    let logger: AppLogger;
    let cache: CatalogueCache;

    const cacheDirectory = (): Directory => new Directory(Paths.document, 'models/catalogue');

    const writeRawEntry = async (name: string, payload: unknown): Promise<void> => {
        cacheDirectory().create({ intermediates: true, idempotent: true });
        await cacheDirectory().createFile(name, 'application/json').write(JSON.stringify(payload));
    };

    beforeEach(() => {
        logger = makeLogger();
        cache = new CatalogueCache(logger);
        if (cacheDirectory().exists) {
            cacheDirectory().delete();
        }
    });

    describe('read', () => {
        it('returns null when no entry was ever written', async () => {
            await expect(cache.read('vad')).resolves.toBeNull();
        });

        it('reads back the entry written for the capability', async () => {
            const config = makeConfig();

            await cache.write(config);

            await expect(cache.read('vad')).resolves.toEqual(config);
        });

        it('keeps one file per language so a language never overwrites another', async () => {
            await cache.write(makeConfig({ id: 'vad-fr' }), 'fr');
            await cache.write(makeConfig({ id: 'vad-en' }), 'en');

            await expect(cache.read('vad', 'fr')).resolves.toMatchObject({ id: 'vad-fr' });
            await expect(cache.read('vad', 'en')).resolves.toMatchObject({ id: 'vad-en' });
        });

        it('returns null on a corrupt entry instead of throwing', async () => {
            cacheDirectory().create({ intermediates: true, idempotent: true });
            await cacheDirectory().createFile('vad.json', 'application/json').write('not-json{');

            await expect(cache.read('vad')).resolves.toBeNull();
            expect(logger.debug).toHaveBeenCalledWith(
                '[CatalogueCache] catalogue cache miss',
                expect.objectContaining({ key: 'vad' }),
            );
        });

        it('returns null on an unknown format version', async () => {
            await writeRawEntry('vad.json', {
                formatVersion: CatalogueCache.FORMAT_VERSION + 1,
                config: makeConfig(),
            });

            await expect(cache.read('vad')).resolves.toBeNull();
        });

        it('returns null on an entry without files: hasAllFiles would have nothing to check', async () => {
            await writeRawEntry('vad.json', {
                formatVersion: CatalogueCache.FORMAT_VERSION,
                config: makeConfig({ files: [] }),
            });

            await expect(cache.read('vad')).resolves.toBeNull();
        });

        it('returns null on an entry missing its capability', async () => {
            const config = makeConfig();
            await writeRawEntry('vad.json', {
                formatVersion: CatalogueCache.FORMAT_VERSION,
                config: { id: config.id, files: config.files },
            });

            await expect(cache.read('vad')).resolves.toBeNull();
        });
    });

    describe('write', () => {
        it('creates the catalogue directory on the first write', async () => {
            await cache.write(makeConfig());

            expect(cacheDirectory().exists).toBe(true);
        });

        it('never throws when the file cannot be written', async () => {
            const write = jest.spyOn(File.prototype, 'write').mockRejectedValueOnce(new Error('disk full'));

            try {
                await expect(cache.write(makeConfig())).resolves.toBeUndefined();
                expect(logger.warn).toHaveBeenCalledWith(
                    '[CatalogueCache] catalogue cache write failed',
                    expect.objectContaining({ key: 'vad' }),
                );
            } finally {
                write.mockRestore();
            }
        });
    });

    describe('invalidate', () => {
        it('drops the entry so the next read misses', async () => {
            await cache.write(makeConfig(), 'fr');

            cache.invalidate('vad', 'fr');

            await expect(cache.read('vad', 'fr')).resolves.toBeNull();
        });

        it('leaves the other languages untouched', async () => {
            await cache.write(makeConfig({ id: 'vad-fr' }), 'fr');
            await cache.write(makeConfig({ id: 'vad-en' }), 'en');

            cache.invalidate('vad', 'fr');

            await expect(cache.read('vad', 'en')).resolves.toMatchObject({ id: 'vad-en' });
        });

        it('is a no-op when the entry is already absent', () => {
            expect(() => cache.invalidate('vad', 'fr')).not.toThrow();
        });
    });
});
