import type { ModelConfig } from '@/Api';
import type { AsrEngineSetting } from '@/InferenceModel/Asr/AsrEngineSetting';
import { AsrEngineKind } from '@/InferenceModel/Asr/Contract/AsrEngineKind';
import type { CatalogCache } from '@/InferenceModel/Installation/CatalogCache';
import type { ConfigProvider } from '@/InferenceModel/Installation/ConfigProvider';
import type { DownloadNetworkAuthorizer } from '@/InferenceModel/Installation/DownloadNetworkAuthorizer';
import type { ModelArtifactStorage } from '@/InferenceModel/Installation/ModelArtifactStorage';
import { ModelConfigResolver } from '@/InferenceModel/Installation/ModelConfigResolver';
import { DownloadNetworkRefusal, ModelDownloadBlockedException } from '@/Exception';
import type { Localization } from '@/Localization';

const CAPABILITY = 'vad';

const makeConfig = (overrides: Partial<ModelConfig> = {}): ModelConfig => ({
    capability: CAPABILITY,
    id: 'silero-vad-v5',
    version: '1.0.0',
    minAppVersion: '1.0.0',
    requirements: {},
    files: [{ url: 'https://models.example.com/vad/encoder.pte', hash: 'goodhash', sizeBytes: 16 }],
    ...overrides,
});

describe('ModelConfigResolver', () => {
    let config: ModelConfig;
    let storage: { hasAllFiles: jest.Mock };
    let catalogCache: { read: jest.Mock; write: jest.Mock };
    let configProvider: { getConfig: jest.Mock };
    let networkAuthorizer: { assertOnline: jest.Mock };
    let localization: { getLocale: jest.Mock };
    let asrEngineSetting: { getKind: jest.Mock };

    const makeResolver = (): ModelConfigResolver =>
        new ModelConfigResolver(
            storage as unknown as ModelArtifactStorage,
            catalogCache as unknown as CatalogCache,
            configProvider as unknown as ConfigProvider,
            networkAuthorizer as unknown as DownloadNetworkAuthorizer,
            localization as unknown as Localization,
            asrEngineSetting as unknown as AsrEngineSetting,
        );

    beforeEach(() => {
        config = makeConfig();
        storage = { hasAllFiles: jest.fn(() => true) };
        catalogCache = { read: jest.fn(async () => null), write: jest.fn(async () => undefined) };
        configProvider = { getConfig: jest.fn(async () => config) };
        networkAuthorizer = { assertOnline: jest.fn(async () => undefined) };
        localization = { getLocale: jest.fn((): string => 'fr') };
        asrEngineSetting = { getKind: jest.fn((): AsrEngineKind => AsrEngineKind.Whisper) };
    });

    describe('getLanguage', () => {
        it('keeps the language the caller knows', () => {
            expect(makeResolver().getLanguage('en')).toBe('en');
        });

        it('falls back to the session locale', () => {
            expect(makeResolver().getLanguage()).toBe('fr');
            expect(localization.getLocale).toHaveBeenCalled();
        });
    });

    describe('findInstalled', () => {
        it('answers null when the local entry is missing', async () => {
            await expect(makeResolver().findInstalled(CAPABILITY)).resolves.toBeNull();
        });

        it('answers null when the local entry is present but its files are not all on disk', async () => {
            catalogCache.read.mockResolvedValue(config);
            storage.hasAllFiles.mockReturnValue(false);

            await expect(makeResolver().findInstalled(CAPABILITY)).resolves.toBeNull();
        });

        it('answers the cached config without touching the network', async () => {
            catalogCache.read.mockResolvedValue(config);

            await expect(makeResolver().findInstalled(CAPABILITY, 'fr')).resolves.toEqual(config);
            expect(catalogCache.read).toHaveBeenCalledWith(CAPABILITY, 'fr');
            expect(configProvider.getConfig).not.toHaveBeenCalled();
        });
    });

    describe('isInstalled', () => {
        it('answers true from the installed entry without the network', async () => {
            catalogCache.read.mockResolvedValue(config);

            await expect(makeResolver().isInstalled(CAPABILITY)).resolves.toBe(true);
            expect(configProvider.getConfig).not.toHaveBeenCalled();
        });

        it('falls back to the network when the local entry is missing', async () => {
            await expect(makeResolver().isInstalled(CAPABILITY)).resolves.toBe(true);
            expect(configProvider.getConfig).toHaveBeenCalledWith(CAPABILITY, 'fr');
        });

        it('primes the catalogue when the bundle already sits on disk', async () => {
            await expect(makeResolver().isInstalled(CAPABILITY)).resolves.toBe(true);

            expect(catalogCache.write).toHaveBeenCalledWith(config, 'fr');
        });

        it('never primes the catalogue while the files are missing', async () => {
            storage.hasAllFiles.mockReturnValue(false);

            await expect(makeResolver().isInstalled(CAPABILITY)).resolves.toBe(false);

            expect(catalogCache.write).not.toHaveBeenCalled();
        });

        it('answers false when the network config has files missing', async () => {
            storage.hasAllFiles.mockReturnValue(false);

            await expect(makeResolver().isInstalled(CAPABILITY)).resolves.toBe(false);
        });

        it('answers false when no cache exists and the network is down', async () => {
            configProvider.getConfig.mockRejectedValue(new Error('offline'));

            await expect(makeResolver().isInstalled(CAPABILITY)).resolves.toBe(false);
        });
    });

    describe('markAsInstalled', () => {
        it('writes the entry once its files are on disk', async () => {
            await expect(makeResolver().markAsInstalled(config, 'fr')).resolves.toBeUndefined();
            expect(catalogCache.write).toHaveBeenCalledWith(config, 'fr');
        });

        it('skips the write while the files are missing', async () => {
            storage.hasAllFiles.mockReturnValue(false);

            await expect(makeResolver().markAsInstalled(config)).resolves.toBeUndefined();
            expect(catalogCache.write).not.toHaveBeenCalled();
        });
    });

    describe('refreshInstalled', () => {
        it('replaces the entry when the fresh version is already on disk', async () => {
            const fresh = makeConfig({ version: '2.0.0' });
            configProvider.getConfig.mockResolvedValue(fresh);

            await makeResolver().refreshInstalled(CAPABILITY);

            expect(catalogCache.write).toHaveBeenCalledWith(fresh, 'fr');
        });

        it('keeps the working entry when the fresh version is not downloaded yet', async () => {
            configProvider.getConfig.mockResolvedValue(makeConfig({ version: '2.0.0' }));
            storage.hasAllFiles.mockReturnValue(false);

            await makeResolver().refreshInstalled(CAPABILITY);

            expect(catalogCache.write).not.toHaveBeenCalled();
        });

        it('never touches the network while offline', async () => {
            networkAuthorizer.assertOnline.mockRejectedValue(new ModelDownloadBlockedException(DownloadNetworkRefusal.Offline));

            await expect(makeResolver().refreshInstalled(CAPABILITY)).resolves.toBeUndefined();

            expect(configProvider.getConfig).not.toHaveBeenCalled();
            expect(catalogCache.write).not.toHaveBeenCalled();
        });

        it('keeps the installed entry when the catalogue fetch fails', async () => {
            configProvider.getConfig.mockRejectedValue(new Error('offline'));

            await expect(makeResolver().refreshInstalled(CAPABILITY)).resolves.toBeUndefined();

            expect(catalogCache.write).not.toHaveBeenCalled();
        });
    });

    describe('resolve', () => {
        it('answers from the cache without touching the network', async () => {
            catalogCache.read.mockResolvedValue(config);

            await expect(makeResolver().resolve(CAPABILITY)).resolves.toEqual(config);
            expect(configProvider.getConfig).not.toHaveBeenCalled();
        });

        it('falls back to the network when the cache is empty', async () => {
            await expect(makeResolver().resolve(CAPABILITY, 'fr')).resolves.toEqual(config);
            expect(configProvider.getConfig).toHaveBeenCalledWith(CAPABILITY, 'fr');
        });
    });

    describe('asr engine variant', () => {
        const whisperConfig = makeConfig({
            capability: 'asr',
            id: 'asr-whisper-large-v3-turbo-int8',
            files: [{ url: 'https://models.example.com/asr/encode.pte', hash: 'whisperhash', sizeBytes: 16 }],
        });
        const parakeetConfig = makeConfig({
            capability: 'asr',
            id: 'asr-parakeet-ultra-int8',
            files: [{ url: 'https://models.example.com/asr/encoder.pte', hash: 'parakeethash', sizeBytes: 16 }],
        });

        it('reads the bare capability key for the default Whisper engine', async () => {
            catalogCache.read.mockResolvedValue(whisperConfig);

            await expect(makeResolver().findInstalled('asr')).resolves.toEqual(whisperConfig);
            expect(catalogCache.read).toHaveBeenCalledWith('asr', 'fr');
        });

        it('reads and fetches the Parakeet variant under its own cache key', async () => {
            asrEngineSetting.getKind.mockReturnValue(AsrEngineKind.ParakeetUltra);
            configProvider.getConfig.mockResolvedValue(parakeetConfig);

            await expect(makeResolver().resolve('asr')).resolves.toEqual(parakeetConfig);
            expect(catalogCache.read).toHaveBeenCalledWith('asr-parakeet-ultra', 'fr');
            expect(configProvider.getConfig).toHaveBeenCalledWith('asr', 'fr', 'asr-parakeet-ultra-int8');
        });

        it('writes the Parakeet config under its own cache key', async () => {
            await makeResolver().markAsInstalled(parakeetConfig, 'fr');

            expect(catalogCache.write).toHaveBeenCalledWith(parakeetConfig, 'fr', 'asr-parakeet-ultra');
        });

        it('keeps the two-argument write for the Whisper and non-ASR configs', async () => {
            await makeResolver().markAsInstalled(whisperConfig, 'fr');
            await makeResolver().markAsInstalled(config, 'fr');

            expect(catalogCache.write).toHaveBeenNthCalledWith(1, whisperConfig, 'fr');
            expect(catalogCache.write).toHaveBeenNthCalledWith(2, config, 'fr');
        });
    });

    describe('resolveOverNetwork', () => {
        it('fetches the config when the device is online', async () => {
            await expect(makeResolver().resolveOverNetwork(CAPABILITY)).resolves.toEqual(config);
            expect(configProvider.getConfig).toHaveBeenCalledWith(CAPABILITY, 'fr');
        });

        it('refuses with the structured Offline refusal without calling the API', async () => {
            networkAuthorizer.assertOnline.mockRejectedValue(new ModelDownloadBlockedException(DownloadNetworkRefusal.Offline));

            const failure = makeResolver().resolveOverNetwork(CAPABILITY);

            await expect(failure).rejects.toBeInstanceOf(ModelDownloadBlockedException);
            await expect(failure).rejects.toMatchObject({ refusal: DownloadNetworkRefusal.Offline });
            expect(configProvider.getConfig).not.toHaveBeenCalled();
        });
    });
});
