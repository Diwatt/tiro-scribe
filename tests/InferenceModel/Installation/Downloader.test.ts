import type { InferenceModelFile, ModelConfig } from '@/Api';
import type { AppLogger } from '@/Core/AppLogger';
import { DownloadState } from '@/InferenceModel/Installation/DownloadState';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import type { ChecksumVerifier } from '@/InferenceModel/Installation/ChecksumVerifier';
import type { ConfigProvider } from '@/InferenceModel/Installation/ConfigProvider';
import type { ModelDownloadQueue } from '@/InferenceModel/Installation/ModelDownloadQueue';
import type { ModelArtifactStorage } from '@/InferenceModel/Installation/ModelArtifactStorage';
import type { ModelInstallationFeed } from '@/InferenceModel/Installation/ModelInstallationFeed';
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
    let queueManager: { getActiveDownload: jest.Mock; add: jest.Mock; getOrCreateExecutor: jest.Mock };
    let state$: ReturnType<typeof observable<DownloadState>>;

    const makeDownloader = (): Downloader => {
        const executor = { state$, start: jest.fn(async (): Promise<void> => {}) } as unknown as ModelDownload;
        queueManager.getOrCreateExecutor.mockReturnValue(executor);

        return new Downloader(
            makeLogger(),
            storage as unknown as ModelArtifactStorage,
            queueManager as unknown as ModelDownloadQueue,
            { getConfig: jest.fn(async () => config) } as unknown as ConfigProvider,
            { notifyModelInstalled: jest.fn() } as unknown as ModelInstallationFeed,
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
        queueManager = {
            getActiveDownload: jest.fn(() => undefined),
            add: jest.fn(async () => ({}) as never),
            getOrCreateExecutor: jest.fn(),
        };
    });

    describe('hasIntactFiles', () => {
        it('is true when every installed file matches its install hash', async () => {
            checksums.verify.mockResolvedValue(undefined);

            await expect(makeDownloader().hasIntactFiles(CAPABILITY)).resolves.toBe(true);
            expect(checksums.verify).toHaveBeenCalledWith(localFile, 'goodhash');
        });

        it('is false on the first checksum mismatch', async () => {
            checksums.verify.mockRejectedValue(new Error('Hash mismatch for encoder.pte'));

            await expect(makeDownloader().hasIntactFiles(CAPABILITY)).resolves.toBe(false);
        });

        it('ignores files absent from disk: their absence is the download path, not corruption', async () => {
            localFile.exists = false;

            await expect(makeDownloader().hasIntactFiles(CAPABILITY)).resolves.toBe(true);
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
    });
});
