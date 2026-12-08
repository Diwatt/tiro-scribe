import type { InferenceModelFile, ModelConfig } from '@/Api';
import type { AppLogger } from '@/Core/AppLogger';
import { DownloadNetworkRefusal, ModelDownloadBlockedException } from '@/Exception';
import { DownloadNetworkAuthorizer } from '@/InferenceModel/Installation/DownloadNetworkAuthorizer';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import type { ChecksumVerifier } from '@/InferenceModel/Installation/ChecksumVerifier';
import type { ConfigProvider } from '@/InferenceModel/Installation/ConfigProvider';
import type { ModelDownloadQueue } from '@/InferenceModel/Installation/ModelDownloadQueue';
import type { ModelArtifactStorage } from '@/InferenceModel/Installation/ModelArtifactStorage';
import type { ModelInstallationAnnouncer } from '@/InferenceModel/Installation/ModelInstallationAnnouncer';
import { observable } from '@legendapp/state';

const CAPABILITY = 'vad';

const makeLogger = (): AppLogger => ({ debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() } as unknown as AppLogger);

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
    let localFile: { uri: string; exists: boolean } & Record<string, unknown>;
    let storage: { getFile: jest.Mock; hasAllFiles: jest.Mock; erase: jest.Mock };
    let checksums: { verify: jest.Mock };
    let queueManager: { getActiveDownload: jest.Mock; add: jest.Mock; getOrCreateDownload: jest.Mock };
    let networkAuthorizer: { assertDownloadAllowed: jest.Mock };
    let state$: ReturnType<typeof observable<DownloadState>>;

    const makeDownloader = (): Downloader => {
        const download = { state$, start: jest.fn(async (): Promise<void> => {}) } as unknown as ModelDownload;
        queueManager.getOrCreateDownload.mockReturnValue(download);

        return new Downloader(
            makeLogger(),
            storage as unknown as ModelArtifactStorage,
            queueManager as unknown as ModelDownloadQueue,
            { getConfig: jest.fn(async () => config) } as unknown as ConfigProvider,
            networkAuthorizer as unknown as DownloadNetworkAuthorizer,
            { notifyModelInstalled: jest.fn() } as unknown as ModelInstallationAnnouncer,
            checksums as unknown as ChecksumVerifier,
        );
    };

    beforeEach(() => {
        config = makeConfig();
        localFile = { uri: 'file:///documents/models/silero-vad-v5/encoder.pte', exists: true };
        storage = {
            getFile: jest.fn(() => localFile as unknown as File),
            hasAllFiles: jest.fn(() => false),
            erase: jest.fn(),
        };
        checksums = { verify: jest.fn() };
        state$ = observable<DownloadState>(DownloadState.Downloading);
        networkAuthorizer = { assertDownloadAllowed: jest.fn(async () => undefined) };
        queueManager = {
            getActiveDownload: jest.fn(() => undefined),
            add: jest.fn(async () => ({}) as never),
            getOrCreateDownload: jest.fn(),
        };
    });

    describe('isBundleCorrupted', () => {
        it('is false when every installed file matches its install hash', async () => {
            checksums.verify.mockResolvedValue(undefined);

            await expect(makeDownloader().isBundleCorrupted(CAPABILITY)).resolves.toBe(false);
            expect(checksums.verify).toHaveBeenCalledWith(localFile, 'goodhash');
        });

        it('is true on the first checksum mismatch', async () => {
            checksums.verify.mockRejectedValue(new Error('Hash mismatch for encoder.pte'));

            await expect(makeDownloader().isBundleCorrupted(CAPABILITY)).resolves.toBe(true);
        });

        it('ignores files absent from disk: their absence is the download path, not corruption', async () => {
            localFile.exists = false;

            await expect(makeDownloader().isBundleCorrupted(CAPABILITY)).resolves.toBe(false);
            expect(checksums.verify).not.toHaveBeenCalled();
        });
    });

    describe('reinstall', () => {
        it('erases the whole bundle and queues the re-download once', async () => {
            await makeDownloader().reinstall(CAPABILITY);

            expect(storage.erase).toHaveBeenCalledWith(config, config.files[0]);
            expect(queueManager.add).toHaveBeenCalledTimes(1);
            expect(queueManager.getActiveDownload).toHaveBeenCalledWith(CAPABILITY);
        });

        it('reuses an in-flight download instead of queueing a second one', async () => {
            queueManager.getActiveDownload.mockReturnValue({ state$ } as unknown as ModelDownload);

            await makeDownloader().reinstall(CAPABILITY);

            expect(storage.erase).not.toHaveBeenCalled();
            expect(queueManager.add).not.toHaveBeenCalled();
        });

        it('defers instead of erasing when the network policy refuses', async () => {
            networkAuthorizer.assertDownloadAllowed.mockRejectedValue(
                new ModelDownloadBlockedException(DownloadNetworkRefusal.WifiRequired),
            );

            await expect(makeDownloader().reinstall(CAPABILITY)).resolves.toBeUndefined();

            expect(storage.erase).not.toHaveBeenCalled();
            expect(queueManager.add).not.toHaveBeenCalled();
        });
    });

    describe('download', () => {
        it('throws the structured refusal before queueing when the network policy refuses', async () => {
            networkAuthorizer.assertDownloadAllowed.mockRejectedValue(
                new ModelDownloadBlockedException(DownloadNetworkRefusal.WifiRequired),
            );

            const failure = makeDownloader().download(CAPABILITY);

            await expect(failure).rejects.toBeInstanceOf(ModelDownloadBlockedException);
            await expect(failure).rejects.toMatchObject({ refusal: DownloadNetworkRefusal.WifiRequired });
            expect(queueManager.add).not.toHaveBeenCalled();
        });

        it('queues the download when the network policy allows it', async () => {
            await makeDownloader().download(CAPABILITY);

            expect(networkAuthorizer.assertDownloadAllowed).toHaveBeenCalledTimes(1);
            expect(queueManager.add).toHaveBeenCalledTimes(1);
        });
    });
});
