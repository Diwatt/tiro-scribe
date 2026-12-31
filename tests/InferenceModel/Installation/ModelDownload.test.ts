/**
 * ModelDownload tests.
 *
 * Tests the download task execution with a module-mocked HttpFileTransfer
 * (Promise-based) and constructor-injected fakes for ChecksumVerifier and
 * ModelArtifactStorage. Verifies per-file progress reaches 100%, overall
 * progress calculation for multiple files, correct lifecycle state
 * transitions, and the cancellation path.
 */

import type { InferenceModelFile, ModelConfig } from '@/Api';
import { InferenceModelDownloaderException } from '@/Exception';
import { ModelDownloadTask, ModelDownloadTaskStatus } from '@/Entity';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import type { AppLogger } from '@/Core/AppLogger';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockDownload = jest.fn().mockImplementation(async (_url: string, _totalBytes: number, onProgress?: (p: number) => void) => {
    // Simulate the polling callbacks that HttpFileTransfer fires
    if (onProgress) {
        onProgress(0.5);
        onProgress(1);
    }
});
const mockVerify = jest.fn().mockResolvedValue(undefined);
const mockGetFile = jest.fn().mockReturnValue({ uri: 'file://models/test-file.bin' });
const mockEnsureDirectories = jest.fn().mockResolvedValue(undefined);
const mockWake = jest.fn();
const mockPartFile = { uri: 'file://models/test-file.bin.part', exists: true };
const mockPromote = jest.fn();
const mockDiscard = jest.fn();

jest.mock('@/InferenceModel/Installation/HttpFileTransfer', () => ({
    HttpFileTransfer: jest.fn().mockImplementation(() => ({
        download: mockDownload,
        partFile: mockPartFile,
        promote: mockPromote,
        discard: mockDiscard,
    })),
}));

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import type { ModelInstallationAnnouncer } from '@/InferenceModel/Installation/ModelInstallationAnnouncer';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const makeLogger = (): AppLogger => ({
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    extend: jest.fn(),
    enable: jest.fn(),
    disable: jest.fn(),
    getExtensions: jest.fn(() => []),
    setSeverity: jest.fn(() => 'debug'),
    getSeverity: jest.fn(() => 'debug'),
    patchConsole: jest.fn(),
} as unknown as AppLogger);

const makeFile = (overrides: Partial<InferenceModelFile> = {}): InferenceModelFile => ({
    url: 'https://example.com/models/file-a.bin',
    hash: 'abc123',
    sizeBytes: 1024,
    ...overrides,
});

const makeConfig = (files: InferenceModelFile[] = [makeFile()]): ModelConfig => ({
    id: 'model-1',
    version: '1.0.0',
    files,
    minAppVersion: '1.0.0',
    requirements: {},
    capability: 'test_capability',
});

const makeQueueEntity = (status: ModelDownloadTaskStatus = ModelDownloadTaskStatus.Pending): ModelDownloadTask => {
    const entity = new ModelDownloadTask({ capability: 'test_capability' });
    entity.uuid = 'queue-test-uuid';
    entity.capability = 'test_capability';
    entity.status = status;
    entity.progressPercent = status === ModelDownloadTaskStatus.Completed ? 100 : 0;
    entity.errorMessage = '';
    return entity;
};

const makeAnnouncer = (): ModelInstallationAnnouncer => ({ notifyModelInstalled: mockWake } as unknown as ModelInstallationAnnouncer);

const waitForDownloadState = async (
    download: ModelDownload,
    expected: DownloadState,
): Promise<void> => {
    const maxAttempts = 100;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        if (download.getState() === expected) {
            return;
        }
        await Promise.resolve();
    }
    throw new Error(`Download did not reach state "${expected}" (current: "${download.getState()}")`);
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ModelDownload', () => {
    let mockLogger: ReturnType<typeof makeLogger>;

    beforeEach(() => {
        jest.clearAllMocks();
        mockLogger = makeLogger();
    });

    describe('start', () => {
        it('should set currentFileProgress to 100 after each file downloads', async () => {
            const config = makeConfig([makeFile()]);
            const download = new ModelDownload(
                mockLogger,
                makeQueueEntity(),
                config,
                { verify: mockVerify } as any,
                { getFile: mockGetFile, ensureDirectories: mockEnsureDirectories } as any,
            );

            await download.start();

            // final onProgress(1) → 100%
            expect(download.currentFileProgress$.get()).toBe(100);
        });

        it('notifies the installation feed exactly once when the download completes', async () => {
            const download = new ModelDownload(
                mockLogger,
                makeQueueEntity(),
                makeConfig([makeFile()]),
                { verify: mockVerify } as any,
                { getFile: mockGetFile, ensureDirectories: mockEnsureDirectories } as any,
                makeAnnouncer(),
            );

            await download.start();

            expect(download.getState()).toBe(DownloadState.Completed);
            expect(mockWake).toHaveBeenCalledTimes(1);
        });

        it('never notifies the installation feed when the download fails', async () => {
            mockDownload.mockRejectedValueOnce(new Error('network down'));
            const download = new ModelDownload(
                mockLogger,
                makeQueueEntity(),
                makeConfig([makeFile()]),
                { verify: mockVerify } as any,
                { getFile: mockGetFile, ensureDirectories: mockEnsureDirectories } as any,
                makeAnnouncer(),
            );

            await expect(download.start()).rejects.toThrow('network down');

            expect(download.getState()).toBe(DownloadState.Failed);
            expect(mockWake).not.toHaveBeenCalled();
        });

        it('should call checksumVerifier.verify on the downloaded part', async () => {
            const file = makeFile();
            const config = makeConfig([file]);
            const download = new ModelDownload(
                mockLogger,
                makeQueueEntity(),
                config,
                { verify: mockVerify } as any,
                { getFile: mockGetFile, ensureDirectories: mockEnsureDirectories } as any,
            );

            await download.start();

            expect(mockVerify).toHaveBeenCalledTimes(1);
            expect(mockVerify).toHaveBeenCalledWith(mockPartFile, file.hash);
        });

        it('promotes the verified part to its destination', async () => {
            const download = new ModelDownload(
                mockLogger,
                makeQueueEntity(),
                makeConfig([makeFile()]),
                { verify: mockVerify } as any,
                { getFile: mockGetFile, ensureDirectories: mockEnsureDirectories } as any,
            );

            await download.start();

            expect(mockPromote).toHaveBeenCalledTimes(1);
            expect(mockDiscard).not.toHaveBeenCalled();
        });

        it('skips a file already on disk with the expected size', async () => {
            const file = makeFile({ sizeBytes: 1024 });
            const getFile = jest.fn().mockReturnValue({ uri: 'file://models/a.bin', exists: true, size: 1024 });
            const download = new ModelDownload(
                mockLogger,
                makeQueueEntity(),
                makeConfig([file]),
                { verify: mockVerify } as any,
                { getFile, ensureDirectories: mockEnsureDirectories } as any,
            );

            await download.start();

            expect(mockDownload).not.toHaveBeenCalled();
            expect(mockVerify).not.toHaveBeenCalled();
            expect(mockPromote).not.toHaveBeenCalled();
            expect(download.currentFileProgress$.get()).toBe(100);
            expect(download.getState()).toBe(DownloadState.Completed);
        });

        it('downloads a file whose on-disk size differs from the expected size', async () => {
            const file = makeFile({ sizeBytes: 1024 });
            const getFile = jest.fn().mockReturnValue({ uri: 'file://models/a.bin', exists: true, size: 512 });
            const download = new ModelDownload(
                mockLogger,
                makeQueueEntity(),
                makeConfig([file]),
                { verify: mockVerify } as any,
                { getFile, ensureDirectories: mockEnsureDirectories } as any,
            );

            await download.start();

            expect(mockDownload).toHaveBeenCalledTimes(1);
        });

        it('discards the part and never promotes it when the checksum fails', async () => {
            mockVerify.mockRejectedValueOnce(new InferenceModelDownloaderException('Hash mismatch'));
            const download = new ModelDownload(
                mockLogger,
                makeQueueEntity(),
                makeConfig([makeFile()]),
                { verify: mockVerify } as any,
                { getFile: mockGetFile, ensureDirectories: mockEnsureDirectories } as any,
            );

            await expect(download.start()).rejects.toThrow(InferenceModelDownloaderException);

            expect(mockDiscard).toHaveBeenCalledTimes(1);
            expect(mockPromote).not.toHaveBeenCalled();
        });

        it('should calculate overall progress correctly for multiple files', async () => {
            const fileA = makeFile({ url: 'https://example.com/a.bin', sizeBytes: 1000 });
            const fileB = makeFile({ url: 'https://example.com/b.bin', sizeBytes: 3000 });
            const config = makeConfig([fileA, fileB]);

            const progressValues: number[] = [];
            const download = new ModelDownload(
                mockLogger,
                makeQueueEntity(),
                config,
                { verify: mockVerify } as any,
                { getFile: mockGetFile, ensureDirectories: mockEnsureDirectories } as any,
            );
            const dispose = download.progress$.onChange(({ value }) => {
                if (value !== progressValues[progressValues.length - 1]) {
                    progressValues.push(value);
                }
            });

            await download.start();
            dispose();

            // Each file's downloader fires chunk progress 0.5 then 1
            // File A: 0 + 0.5*1000 / 4000 = 12.5%, 0 + 1*1000 / 4000 = 25%
            // File B: 1000 + 0.5*3000 / 4000 = 62.5%, 1000 + 1*3000 / 4000 = 100%
            expect(progressValues).toEqual([12.5, 25, 62.5, 100]);
            expect(download.progress$.get()).toBe(100);
        });

        it('should set currentFileName for each file in sequence', async () => {
            const fileA = makeFile({ url: 'https://example.com/models/alpha.bin' });
            const fileB = makeFile({ url: 'https://example.com/models/bravo.bin' });
            const config = makeConfig([fileA, fileB]);

            const fileNames: string[] = [];
            const download = new ModelDownload(
                mockLogger,
                makeQueueEntity(),
                config,
                { verify: mockVerify } as any,
                { getFile: mockGetFile, ensureDirectories: mockEnsureDirectories } as any,
            );
            const dispose = download.currentFileName$.onChange(({ value }) => {
                if (value) {
                    fileNames.push(value);
                }
            });

            await download.start();
            dispose();

            expect(fileNames).toEqual(['alpha.bin', 'bravo.bin']);
        });

        it('should emit Pending, Downloading then Completed when a pending download succeeds', async () => {
            const config = makeConfig([makeFile()]);
            const download = new ModelDownload(
                mockLogger,
                makeQueueEntity(ModelDownloadTaskStatus.Pending),
                config,
                { verify: mockVerify } as any,
                { getFile: mockGetFile, ensureDirectories: mockEnsureDirectories } as any,
            );

            const observedStates: DownloadState[] = [];
            const dispose = download.state$.onChange(
                ({ value }) => observedStates.push(value),
                { initial: true },
            );

            await download.start();
            dispose();

            expect(observedStates).toEqual([
                DownloadState.Pending,
                DownloadState.Downloading,
                DownloadState.Completed,
            ]);
        });

        it('should transition to Failed when download throws', async () => {
            mockDownload.mockRejectedValueOnce(new Error('Network failure'));

            const config = makeConfig([makeFile()]);
            const download = new ModelDownload(
                mockLogger,
                makeQueueEntity(),
                config,
                { verify: mockVerify } as any,
                { getFile: mockGetFile, ensureDirectories: mockEnsureDirectories } as any,
            );

            await expect(download.start()).rejects.toThrow('Network failure');

            expect(download.getState()).toBe(DownloadState.Failed);
            expect(download.getError()).toBe('Network failure');
        });

        it('should transition to Failed when checksum verification throws', async () => {
            mockVerify.mockRejectedValueOnce(
                new InferenceModelDownloaderException('Hash mismatch for file'),
            );

            const config = makeConfig([makeFile()]);
            const download = new ModelDownload(
                mockLogger,
                makeQueueEntity(),
                config,
                { verify: mockVerify } as any,
                { getFile: mockGetFile, ensureDirectories: mockEnsureDirectories } as any,
            );

            await expect(download.start()).rejects.toThrow('Hash mismatch for file');

            expect(download.getState()).toBe(DownloadState.Failed);
        });

        it('should update currentFileProgress$ with intermediate values during download', async () => {
            const config = makeConfig([makeFile({ sizeBytes: 2000 })]);

            const fileProgressValues: number[] = [];
            const download = new ModelDownload(
                mockLogger,
                makeQueueEntity(),
                config,
                { verify: mockVerify } as any,
                { getFile: mockGetFile, ensureDirectories: mockEnsureDirectories } as any,
            );
            const dispose = download.currentFileProgress$.onChange(({ value }) => {
                if (value !== fileProgressValues[fileProgressValues.length - 1]) {
                    fileProgressValues.push(value);
                }
            });

            await download.start();
            dispose();

            // Mock fires chunk progress 0.5 → 50%, then 1 → 100%
            expect(fileProgressValues).toEqual([50, 100]);
        });
    });

    describe('cancel', () => {
        it('should be a no-op when not in downloading state', () => {
            const config = makeConfig([makeFile()]);
            const download = new ModelDownload(
                mockLogger,
                makeQueueEntity(ModelDownloadTaskStatus.Completed),
                config,
                { verify: mockVerify } as any,
                { getFile: mockGetFile, ensureDirectories: mockEnsureDirectories } as any,
            );

            download.cancel();

            expect(download.getState()).toBe(DownloadState.Completed);
            expect(download.getError()).toBeUndefined();
        });

        it('should cancel an in-progress download with a cancellation error', async () => {
            mockDownload.mockImplementationOnce(() => new Promise<void>(() => {}));
            const config = makeConfig([makeFile()]);
            const download = new ModelDownload(
                mockLogger,
                makeQueueEntity(ModelDownloadTaskStatus.Pending),
                config,
                { verify: mockVerify } as any,
                { getFile: mockGetFile, ensureDirectories: mockEnsureDirectories } as any,
            );

            const startPromise = download.start();
            startPromise.catch(() => {});
            await waitForDownloadState(download, DownloadState.Downloading);

            download.cancel();

            expect(download.getState()).toBe(DownloadState.Cancelled);
            expect(download.getError()).toBe('Download cancelled by user');
        });
    });

    describe('createCompleted', () => {
        it('should return a download with Completed state and 100 progress', () => {
            const config = makeConfig();
            const download = ModelDownload.createCompleted(
                'test_capability',
                config,
                mockLogger,
                { getFile: mockGetFile, ensureDirectories: mockEnsureDirectories } as any,
                { verify: mockVerify } as any,
            );

            expect(download.getState()).toBe(DownloadState.Completed);
            expect(download.progress$.get()).toBe(100);
        });

        it('never notifies the installation feed: the files were already there', () => {
            const feed = makeAnnouncer();
            const download = ModelDownload.createCompleted(
                'test_capability',
                makeConfig(),
                mockLogger,
                { getFile: mockGetFile, ensureDirectories: mockEnsureDirectories } as any,
                { verify: mockVerify } as any,
                feed,
            );

            expect(download.getState()).toBe(DownloadState.Completed);
            expect(mockWake).not.toHaveBeenCalled();
        });
    });
});
