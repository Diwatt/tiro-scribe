import type { InferenceModelFile, ModelConfig } from '@/Api';
import type { AppLogger } from '@/Core/AppLogger';
import { DownloadNetworkRefusal, ModelDownloadBlockedException } from '@/Exception';
import type { DownloadNetworkAuthorizer } from '@/InferenceModel/Installation/DownloadNetworkAuthorizer';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { ModelConfigResolver } from '@/InferenceModel/Installation/ModelConfigResolver';
import type { IntegrityChecker } from '@/InferenceModel/Installation/IntegrityChecker';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import type { ModelDownloadQueue } from '@/InferenceModel/Installation/ModelDownloadQueue';
import type { ModelArtifactStorage } from '@/InferenceModel/Installation/ModelArtifactStorage';
import { observable } from '@legendapp/state';

const CAPABILITY = 'vad';

const makeLogger = (): AppLogger => ({ debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() } as unknown as AppLogger);

const flushPromises = (): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, 0));

const makeFile = (overrides: Partial<InferenceModelFile> = {}): InferenceModelFile => ({
    url: 'https://models.example.com/vad/encoder.pte',
    hash: 'goodhash',
    sizeBytes: 16,
    ...overrides,
});

const makeConfig = (): ModelConfig => ({
    id: 'silero-vad-v5',
    version: '1.0.0',
    files: [makeFile()],
    minAppVersion: '1.0.0',
    requirements: {},
    capability: CAPABILITY,
});

describe('Downloader', () => {
    let config: ModelConfig;
    let modelFile: { uri: string; exists: boolean } & Record<string, unknown>;
    let storage: {
        getFile: jest.Mock;
        getFileByRole: jest.Mock;
        getUri: jest.Mock;
        getArtifact: jest.Mock;
        hasAllFiles: jest.Mock;
        erase: jest.Mock;
    };
    let queueManager: {
        getActiveDownload: jest.Mock;
        add: jest.Mock;
        getOrCreateDownload: jest.Mock;
        createCompletedDownload: jest.Mock;
    };
    let configResolver: {
        findInstalled: jest.Mock;
        getLanguage: jest.Mock;
        resolve: jest.Mock;
        resolveOverNetwork: jest.Mock;
        markAsInstalled: jest.Mock;
        refreshInstalled: jest.Mock;
    };
    let integrity: { isBundleCorrupted: jest.Mock };
    let networkAuthorizer: { assertDownloadAllowed: jest.Mock };
    let state$: ReturnType<typeof observable<DownloadState>>;

    const makeDownloader = (): Downloader => {
        const download = { state$, start: jest.fn(async (): Promise<void> => {}) } as unknown as ModelDownload;
        queueManager.getOrCreateDownload.mockReturnValue(download);

        return new Downloader(
            makeLogger(),
            storage as unknown as ModelArtifactStorage,
            queueManager as unknown as ModelDownloadQueue,
            configResolver as unknown as ModelConfigResolver,
            integrity as unknown as IntegrityChecker,
            networkAuthorizer as unknown as DownloadNetworkAuthorizer,
        );
    };

    beforeEach(() => {
        config = makeConfig();
        modelFile = { uri: 'file:///documents/models/silero-vad-v5/encoder.pte', exists: true };
        storage = {
            getFile: jest.fn(() => modelFile as unknown as File),
            getFileByRole: jest.fn(() => config.files[0]),
            getUri: jest.fn(() => modelFile.uri),
            getArtifact: jest.fn(() => ({ getUri: () => modelFile.uri })),
            hasAllFiles: jest.fn(() => false),
            erase: jest.fn(),
        };
        state$ = observable<DownloadState>(DownloadState.Downloading);
        configResolver = {
            findInstalled: jest.fn(async () => null),
            getLanguage: jest.fn((appLanguage?: string): string => appLanguage ?? 'fr'),
            resolve: jest.fn(async () => config),
            resolveOverNetwork: jest.fn(async () => config),
            markAsInstalled: jest.fn(async () => undefined),
            refreshInstalled: jest.fn(async () => undefined),
        };
        integrity = { isBundleCorrupted: jest.fn(async () => false) };
        networkAuthorizer = { assertDownloadAllowed: jest.fn(async () => undefined) };
        queueManager = {
            getActiveDownload: jest.fn(() => undefined),
            add: jest.fn(async () => ({}) as never),
            getOrCreateDownload: jest.fn(),
            createCompletedDownload: jest.fn(
                (downloadConfig: ModelConfig) =>
                    ({
                        config: downloadConfig,
                        state$: observable<DownloadState>(DownloadState.Completed),
                        getState: (): DownloadState => DownloadState.Completed,
                    }) as unknown as ModelDownload,
            ),
        };
    });

    describe('download', () => {
        it('hands an installed model back without any network call', async () => {
            configResolver.findInstalled.mockResolvedValue(config);

            const download = await makeDownloader().download(CAPABILITY);
            await flushPromises();

            expect(download.getState()).toBe(DownloadState.Completed);
            expect(queueManager.createCompletedDownload).toHaveBeenCalledWith(config);
            expect(configResolver.resolveOverNetwork).not.toHaveBeenCalled();
            expect(queueManager.add).not.toHaveBeenCalled();
        });

        it('refreshes the installed entry in the background', async () => {
            configResolver.findInstalled.mockResolvedValue(config);

            await makeDownloader().download(CAPABILITY, 'fr');
            await flushPromises();

            expect(configResolver.refreshInstalled).toHaveBeenCalledWith(CAPABILITY, 'fr');
        });

        it('hands a model back at once when the fetched config is already on disk', async () => {
            storage.hasAllFiles.mockReturnValue(true);

            const download = await makeDownloader().download(CAPABILITY);

            expect(download.getState()).toBe(DownloadState.Completed);
            expect(queueManager.createCompletedDownload).toHaveBeenCalledWith(config);
            expect(configResolver.markAsInstalled).toHaveBeenCalledWith(config, undefined);
            expect(queueManager.add).not.toHaveBeenCalled();
        });

        it('marks the capability as installed once the queued download completes', async () => {
            const downloader = makeDownloader();

            await downloader.download(CAPABILITY, 'fr');
            await flushPromises();

            expect(queueManager.add).toHaveBeenCalledWith(CAPABILITY, 'fr');
            expect(configResolver.markAsInstalled).toHaveBeenCalledWith(config, 'fr');
        });

        it('throws the structured refusal before queueing when the network policy refuses', async () => {
            networkAuthorizer.assertDownloadAllowed.mockRejectedValue(
                new ModelDownloadBlockedException(DownloadNetworkRefusal.WifiRequired),
            );

            const failure = makeDownloader().download(CAPABILITY);

            await expect(failure).rejects.toBeInstanceOf(ModelDownloadBlockedException);
            await expect(failure).rejects.toMatchObject({ refusal: DownloadNetworkRefusal.WifiRequired });
            expect(queueManager.add).not.toHaveBeenCalled();
        });
    });

    describe('ensureDownloaded', () => {
        it('resolves once the download completed and marks the capability as installed', async () => {
            state$ = observable<DownloadState>(DownloadState.Completed);
            const downloader = makeDownloader();
            queueManager.getOrCreateDownload.mockReturnValue({
                state$,
                config,
                start: jest.fn(async (): Promise<void> => {}),
            } as unknown as ModelDownload);

            await downloader.ensureDownloaded(CAPABILITY, 'fr');

            expect(configResolver.markAsInstalled).toHaveBeenCalledWith(config, 'fr');
        });
    });

    describe('repairIfCorrupted', () => {
        it('does nothing when the bundle is intact', async () => {
            await expect(makeDownloader().repairIfCorrupted(CAPABILITY)).resolves.toBe(false);

            expect(storage.erase).not.toHaveBeenCalled();
            expect(queueManager.add).not.toHaveBeenCalled();
        });

        it('erases the bundle and queues the re-download when the bundle reads back corrupted', async () => {
            integrity.isBundleCorrupted.mockResolvedValue(true);

            await expect(makeDownloader().repairIfCorrupted(CAPABILITY)).resolves.toBe(true);

            expect(storage.erase).toHaveBeenCalledWith(config, config.files[0]);
            expect(queueManager.add).toHaveBeenCalledTimes(1);
        });

        it('reuses an in-flight download instead of erasing and queueing twice', async () => {
            integrity.isBundleCorrupted.mockResolvedValue(true);
            queueManager.getActiveDownload.mockReturnValue({ state$ } as unknown as ModelDownload);

            await expect(makeDownloader().repairIfCorrupted(CAPABILITY)).resolves.toBe(true);

            expect(storage.erase).not.toHaveBeenCalled();
            expect(queueManager.add).not.toHaveBeenCalled();
        });

        it('keeps the corrupted files on disk while the network policy refuses', async () => {
            integrity.isBundleCorrupted.mockResolvedValue(true);
            networkAuthorizer.assertDownloadAllowed.mockRejectedValue(
                new ModelDownloadBlockedException(DownloadNetworkRefusal.WifiRequired),
            );

            await expect(makeDownloader().repairIfCorrupted(CAPABILITY)).resolves.toBe(true);

            expect(storage.erase).not.toHaveBeenCalled();
            expect(queueManager.add).not.toHaveBeenCalled();
        });

        it('propagates an unexpected failure instead of deferring', async () => {
            integrity.isBundleCorrupted.mockResolvedValue(true);
            networkAuthorizer.assertDownloadAllowed.mockRejectedValue(new Error('boom'));

            await expect(makeDownloader().repairIfCorrupted(CAPABILITY)).rejects.toThrow('boom');
        });
    });

    describe('retryDownload', () => {
        it('checks the network policy, starts the download and caches the installed bundle', async () => {
            const download = { config, start: jest.fn(async (): Promise<void> => {}) } as unknown as ModelDownload;

            await makeDownloader().retryDownload(download, 'fr');

            expect(networkAuthorizer.assertDownloadAllowed).toHaveBeenCalledTimes(1);
            expect((download.start as jest.Mock)).toHaveBeenCalledTimes(1);
            expect(configResolver.markAsInstalled).toHaveBeenCalledWith(config, 'fr');
        });

        it('does not start the download while the network policy refuses', async () => {
            const download = { config, start: jest.fn(async (): Promise<void> => {}) } as unknown as ModelDownload;
            networkAuthorizer.assertDownloadAllowed.mockRejectedValue(
                new ModelDownloadBlockedException(DownloadNetworkRefusal.WifiRequired),
            );

            await expect(makeDownloader().retryDownload(download)).rejects.toBeInstanceOf(
                ModelDownloadBlockedException,
            );
            expect((download.start as jest.Mock)).not.toHaveBeenCalled();
            expect(configResolver.markAsInstalled).not.toHaveBeenCalled();
        });

        it('propagates a failed start without marking the model installed', async () => {
            const download = {
                config,
                start: jest.fn(async (): Promise<void> => {
                    throw new Error('disk full');
                }),
            } as unknown as ModelDownload;

            await expect(makeDownloader().retryDownload(download)).rejects.toThrow('disk full');
            expect(configResolver.markAsInstalled).not.toHaveBeenCalled();
        });
    });

    describe('getArtifact', () => {
        it('resolves the config then reads the role from the storage', async () => {
            const artifact = await makeDownloader().getArtifact(CAPABILITY, 'encoder');

            expect(configResolver.resolve).toHaveBeenCalledWith(CAPABILITY);
            expect(storage.getArtifact).toHaveBeenCalledWith(config, 'encoder');
            expect(artifact).toEqual({ getUri: expect.any(Function) });
        });
    });

    describe('getLocalPath', () => {
        it('answers from the in-flight download without checking the disk', async () => {
            queueManager.getActiveDownload.mockReturnValue({ config } as unknown as ModelDownload);

            await expect(makeDownloader().getLocalPath(CAPABILITY)).resolves.toBe(modelFile.uri);
            expect(storage.hasAllFiles).not.toHaveBeenCalled();
        });

        it('answers the installed path once every file is on disk', async () => {
            storage.hasAllFiles.mockReturnValue(true);

            await expect(makeDownloader().getLocalPath(CAPABILITY)).resolves.toBe(modelFile.uri);
            expect(configResolver.resolve).toHaveBeenCalledWith(CAPABILITY);
        });

        it('answers null when the bundle is incomplete', async () => {
            await expect(makeDownloader().getLocalPath(CAPABILITY)).resolves.toBeNull();
            expect(storage.getFileByRole).not.toHaveBeenCalled();
        });

        it('answers null when the resolved config has no model file', async () => {
            storage.hasAllFiles.mockReturnValue(true);
            storage.getFileByRole.mockReturnValue(null);

            await expect(makeDownloader().getLocalPath(CAPABILITY)).resolves.toBeNull();
        });
    });
});
