import { observable } from '@legendapp/state';
import { Directory, Paths } from 'expo-file-system';
import type { InferenceModelFile, ModelConfig } from '@/Api';
import type { AppLogger } from '@/Core/AppLogger';
import {
    DownloadNetworkRefusal,
    InferenceModelDownloaderException,
    ModelDownloadBlockedException,
    ModelUnavailableException,
} from '@/Exception';
import { AsrEngineKind } from '@/InferenceModel/Asr';
import type { AsrEngineSetting } from '@/InferenceModel/Asr';
import type { ExecuTorchRuntime } from '@/InferenceModel/ExecuTorch';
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
import { Vad } from '@/InferenceModel/Vad/Vad';
import type { Localization } from '@/Localization';

const VAD_CONFIG_YAML = [
    'vad_args:',
    '  sample_rate: 16000',
    '  window_samples: 512',
    '  context_samples: 0',
    '  hidden_size: 128',
].join('\n');

const makeFile = (path: string, role: NonNullable<InferenceModelFile['role']>, hash: string): InferenceModelFile => ({
    url: `https://models.example.com/${path}`,
    hash,
    sizeBytes: 16,
    role,
});

const STALE_SPEAKER_CONFIG: ModelConfig = {
    capability: 'speaker_id',
    id: 'voxceleb-campp-pte',
    version: '1.0.0',
    minAppVersion: '0.0.0',
    requirements: {},
    files: [makeFile('speaker_id/voxceleb-campp-pte/encoder.pte', 'encoder', 'stalehash')],
};

const FRESH_SPEAKER_CONFIG: ModelConfig = {
    capability: 'speaker_id',
    id: 'voxceleb-campp-250f-pte',
    version: '1.0.0',
    minAppVersion: '0.0.0',
    requirements: {},
    files: [makeFile('speaker_id/campp-250f/encoder.pte', 'encoder', 'freshhash')],
};

const STALE_VAD_CONFIG: ModelConfig = {
    capability: 'vad',
    id: 'silero-vad-v5',
    version: '1.0.0',
    minAppVersion: '0.0.0',
    requirements: {},
    files: [
        makeFile('vad/silero-v5/encoder.pte', 'encoder', 'stalevadhash'),
        makeFile('vad/silero-v5/config.yaml', 'config', 'stalevadconfig'),
    ],
};

const FRESH_VAD_CONFIG: ModelConfig = {
    capability: 'vad',
    id: 'silero-vad-v6.3',
    version: '1.0.0',
    minAppVersion: '0.0.0',
    requirements: {},
    files: [
        makeFile('vad/silero-v6.3/encoder.pte', 'encoder', 'freshvadhash'),
        makeFile('vad/silero-v6.3/config.yaml', 'config', 'freshvadconfig'),
    ],
};

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }) as unknown as AppLogger;

/**
 * The exact device scenario behind the native SIGABRT: the catalogue cache
 * still points at the previous variants (`voxceleb-campp-pte`, `silero-vad-v5`)
 * while the app contract moved to the 250-frame and v6.3 bundles.
 */
describe('stale catalogue entry guarding', () => {
    let installedIds: Set<string>;
    let isOnline: boolean;
    let freshConfigs: Map<string, ModelConfig>;
    let cache: CatalogueCache;
    let storage: ModelArtifactStorage;
    let resolver: ModelConfigResolver;
    let downloader: Downloader;
    let runtime: { load: jest.Mock; run: jest.Mock; createTensor: jest.Mock; createOutputTensors: jest.Mock };
    let configProvider: { getConfig: jest.Mock };
    let networkAuthorizer: { assertOnline: jest.Mock; assertDownloadAllowed: jest.Mock };

    const catalogueDirectory = (): Directory => new Directory(Paths.document, 'models/catalogue');

    const createStorage = (): ModelArtifactStorage =>
        ({
            hasAllFiles: jest.fn((config: ModelConfig): boolean => installedIds.has(config.id)),
            getFile: jest.fn(),
            getFileByRole: jest.fn((config: ModelConfig, role: string): InferenceModelFile => {
                const declared = config.files.find((file) => file.role === role);
                if (declared != null) {
                    return declared;
                }

                return config.files[0];
            }),
            getUri: jest.fn(),
            getArtifact: jest.fn((config: ModelConfig, role: string) => ({
                getUri: (): string => `file:///documents/artifacts/${config.id}/${role}`,
                getText: async (): Promise<string | null> => (role === 'config' ? VAD_CONFIG_YAML : null),
            })),
            erase: jest.fn(),
        }) as unknown as ModelArtifactStorage;

    const createDownloader = (): Downloader => {
        const queueManager = {
            add: jest.fn(async () => ({}) as never),
            getActiveDownload: jest.fn(() => null),
            getOrCreateDownload: jest.fn(
                (_queueEntity: unknown, config: ModelConfig) =>
                    ({
                        state$: observable(DownloadState.Completed),
                        config,
                        start: jest.fn(async (): Promise<void> => {
                            installedIds.add(config.id);
                        }),
                    }) as unknown as ModelDownload,
            ),
        };

        return new Downloader(
            makeLogger(),
            storage,
            queueManager as unknown as ModelDownloadQueue,
            resolver,
            { isBundleCorrupted: jest.fn(async () => false) } as unknown as IntegrityChecker,
            networkAuthorizer as unknown as DownloadNetworkAuthorizer,
            { notifyModelInstalled: jest.fn() } as unknown as ModelInstallationAnnouncer,
            { verify: jest.fn() } as unknown as ChecksumVerifier,
        );
    };

    beforeEach(() => {
        if (catalogueDirectory().exists) {
            catalogueDirectory().delete();
        }
        installedIds = new Set<string>();
        isOnline = true;
        freshConfigs = new Map<string, ModelConfig>([
            ['speaker_id', FRESH_SPEAKER_CONFIG],
            ['vad', FRESH_VAD_CONFIG],
        ]);
        cache = new CatalogueCache(makeLogger());
        storage = createStorage();
        configProvider = {
            getConfig: jest.fn(async (capability: string): Promise<ModelConfig> => {
                const config = freshConfigs.get(capability);
                if (config == null) {
                    throw new InferenceModelDownloaderException(`unknown capability ${capability}`);
                }

                return config;
            }),
        };
        networkAuthorizer = {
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
        const asrEngineSetting = { getKind: jest.fn((): AsrEngineKind => AsrEngineKind.Whisper) };
        const localization = { getLocale: jest.fn((): string => 'fr') } as unknown as Localization;
        resolver = new ModelConfigResolver(
            makeLogger(),
            storage,
            cache,
            configProvider as unknown as ConfigProvider,
            networkAuthorizer as unknown as DownloadNetworkAuthorizer,
            localization,
            asrEngineSetting as unknown as AsrEngineSetting,
        );
        downloader = createDownloader();
        runtime = {
            load: jest.fn(async () => ({})),
            run: jest.fn(),
            createTensor: jest.fn((_dtype: string, shape: readonly number[]) => ({ shape, dispose: jest.fn() })),
            createOutputTensors: jest.fn(() => [
                { shape: [1, 1], dispose: jest.fn() },
                { shape: [2, 1, 128], dispose: jest.fn() },
            ]),
        };
    });

    const seedStaleDevice = async (): Promise<void> => {
        await cache.write(STALE_SPEAKER_CONFIG, 'fr');
        await cache.write(STALE_VAD_CONFIG, 'fr');
        installedIds.add(STALE_SPEAKER_CONFIG.id);
        installedIds.add(STALE_VAD_CONFIG.id);
    };

    describe('online', () => {
        it('drops the stale cache entries and installs the fresh variants', async () => {
            await seedStaleDevice();

            await downloader.ensureDownloaded('speaker_id', 'fr');
            await downloader.ensureDownloaded('vad', 'fr');

            await expect(cache.read('speaker_id', 'fr')).resolves.toMatchObject({ id: 'voxceleb-campp-250f-pte' });
            await expect(cache.read('vad', 'fr')).resolves.toMatchObject({ id: 'silero-vad-v6.3' });
            expect(configProvider.getConfig).toHaveBeenCalledWith('speaker_id', 'fr');
            expect(configProvider.getConfig).toHaveBeenCalledWith('vad', 'fr');
        });

        it('never hands the stale bundle path to a reader while the fresh one downloads', async () => {
            await seedStaleDevice();
            await downloader.ensureDownloaded('vad', 'fr');

            const artifact = await downloader.getArtifact('vad', 'encoder');

            expect(artifact.getUri()).toContain('/silero-vad-v6.3/');
        });
    });

    describe('offline', () => {
        it('refuses the stale variant with a typed unavailable error and loads no program', async () => {
            await seedStaleDevice();
            isOnline = false;
            const vad = new Vad(downloader, runtime as unknown as ExecuTorchRuntime, makeLogger());

            const failure = vad.initialize();

            await expect(failure).rejects.toBeInstanceOf(ModelUnavailableException);
            await expect(failure).rejects.toMatchObject({ capability: 'vad' });
            expect(runtime.load).not.toHaveBeenCalled();
            expect(await vad.isReady()).toBe(false);
        });

        it('drops the stale vad entry so the rejected variant can never be read again', async () => {
            await seedStaleDevice();
            isOnline = false;
            const vad = new Vad(downloader, runtime as unknown as ExecuTorchRuntime, makeLogger());

            await expect(vad.initialize()).rejects.toBeInstanceOf(ModelUnavailableException);

            await expect(cache.read('vad', 'fr')).resolves.toBeNull();
        });

        it('keeps working offline when the cache already sits at the current contract', async () => {
            await cache.write(FRESH_VAD_CONFIG, 'fr');
            installedIds.add(FRESH_VAD_CONFIG.id);
            isOnline = false;
            const vad = new Vad(downloader, runtime as unknown as ExecuTorchRuntime, makeLogger());

            await expect(vad.initialize()).resolves.toBeUndefined();

            expect(runtime.load).toHaveBeenCalledWith('file:///documents/artifacts/silero-vad-v6.3/encoder');
            expect(configProvider.getConfig).not.toHaveBeenCalled();
            expect(networkAuthorizer.assertDownloadAllowed).not.toHaveBeenCalled();
            await expect(cache.read('vad', 'fr')).resolves.toMatchObject({ id: 'silero-vad-v6.3' });
        });
    });
});
