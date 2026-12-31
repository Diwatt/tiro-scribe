import { observable } from '@legendapp/state';
import { Directory, Paths } from 'expo-file-system';
import type { ModelConfig } from '@/Api';
import type { AppLogger } from '@/Core/AppLogger';
import { DownloadNetworkRefusal, ModelDownloadBlockedException } from '@/Exception';
import { AsrEngineKind } from '@/InferenceModel/Asr';
import type { AsrEngineSetting } from '@/InferenceModel/Asr';
import { CatalogueCache } from '@/InferenceModel/Installation/CatalogueCache';
import type { ChecksumVerifier } from '@/InferenceModel/Installation/ChecksumVerifier';
import type { ConfigProvider } from '@/InferenceModel/Installation/ConfigProvider';
import type { DownloadNetworkAuthorizer } from '@/InferenceModel/Installation/DownloadNetworkAuthorizer';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { ModelArtifactStorage } from '@/InferenceModel/Installation/ModelArtifactStorage';
import { ModelConfigResolver } from '@/InferenceModel/Installation/ModelConfigResolver';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import type { ModelDownloadQueue } from '@/InferenceModel/Installation/ModelDownloadQueue';
import type { ModelInstallationAnnouncer } from '@/InferenceModel/Installation/ModelInstallationAnnouncer';
import type { IntegrityChecker } from '@/InferenceModel/Installation/IntegrityChecker';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import type { Localization } from '@/Localization';

const CAPABILITY = 'asr';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }) as unknown as AppLogger;

const makeConfig = (): ModelConfig => ({
    capability: CAPABILITY,
    id: 'asr-whisper-large-v3-turbo-int8',
    version: '1.0.0',
    minAppVersion: '1.0.0',
    requirements: {},
    files: [{ url: 'https://models.example.com/asr/encode.pte', hash: 'goodhash', sizeBytes: 16, role: 'encoder' }],
});

/**
 * The Installer writes the catalogue entry with the language it resolved; a later
 * ensureDownloaded without a language must read that exact same key, otherwise the
 * bundle on disk is a cache miss in airplane mode.
 */
describe('offline catalogue round-trip', () => {
    const catalogueDirectory = (): Directory => new Directory(Paths.document, 'models/catalogue');

    beforeEach(() => {
        if (catalogueDirectory().exists) {
            catalogueDirectory().delete();
        }
    });

    it('ensureDownloaded without a language reads the entry the Installer wrote for fr', async () => {
        const config = makeConfig();
        const logger = makeLogger();
        const cache = new CatalogueCache(logger);
        let hasFiles = false;
        let isOnline = true;

        const storage = {
            hasAllFiles: jest.fn(() => hasFiles),
            getFile: jest.fn(),
            getFileByRole: jest.fn(),
            getUri: jest.fn(),
            getArtifact: jest.fn(),
            erase: jest.fn(),
        };
        const configProvider = {
            getConfig: jest.fn(async (): Promise<ModelConfig> => {
                if (!isOnline) {
                    throw new Error('offline');
                }

                return config;
            }),
        };
        const networkAuthorizer = {
            assertOnline: jest.fn(async () => {
                if (!isOnline) {
                    throw new ModelDownloadBlockedException(DownloadNetworkRefusal.Offline);
                }
            }),
            assertDownloadAllowed: jest.fn(async () => {
                if (!isOnline) {
                    throw new ModelDownloadBlockedException(DownloadNetworkRefusal.Offline);
                }
            }),
        };
        const localization = { getLocale: jest.fn((): string => 'fr') } as unknown as Localization;
        const asrEngineSetting = { getKind: jest.fn((): AsrEngineKind => AsrEngineKind.Whisper) };
        const resolver = new ModelConfigResolver(
            logger,
            storage as unknown as ModelArtifactStorage,
            cache,
            configProvider as unknown as ConfigProvider,
            networkAuthorizer as unknown as DownloadNetworkAuthorizer,
            localization,
            asrEngineSetting as unknown as AsrEngineSetting,
        );
        const queueManager = {
            add: jest.fn(async () => ({}) as never),
            getActiveDownload: jest.fn(() => null),
            getOrCreateDownload: jest.fn(
                () =>
                    ({
                        state$: observable(DownloadState.Completed),
                        config,
                        start: jest.fn(async (): Promise<void> => {
                            hasFiles = true;
                        }),
                    }) as unknown as ModelDownload,
            ),
        };
        const downloader = new Downloader(
            logger,
            storage as unknown as ModelArtifactStorage,
            queueManager as unknown as ModelDownloadQueue,
            resolver,
            { isBundleCorrupted: jest.fn(async () => false) } as unknown as IntegrityChecker,
            networkAuthorizer as unknown as DownloadNetworkAuthorizer,
            { notifyModelInstalled: jest.fn() } as unknown as ModelInstallationAnnouncer,
            { verify: jest.fn() } as unknown as ChecksumVerifier,
        );

        // the Installer path: the language it resolved is part of the key
        await downloader.download(CAPABILITY, 'fr');
        await new Promise<void>((resolve) => setTimeout(resolve, 0));

        await expect(cache.read(CAPABILITY, 'fr')).resolves.toEqual(config);
        await expect(cache.read(CAPABILITY)).resolves.toBeNull();

        // airplane mode: no language at the call site, the resolver supplies the session one
        isOnline = false;
        configProvider.getConfig.mockClear();

        await expect(downloader.ensureDownloaded(CAPABILITY)).resolves.toBeDefined();

        expect(configProvider.getConfig).not.toHaveBeenCalled();
        expect(networkAuthorizer.assertDownloadAllowed).toHaveBeenCalledTimes(1);
    });
});
