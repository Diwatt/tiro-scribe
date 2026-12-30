/**
 * HttpFileTransfer tests.
 *
 * Tests the Range resume flow of the native download task: a `.part` file
 * accumulates the bytes, a `.chunk` file receives the ranged answer (206) or
 * the whole file (200 fallback), a partial chunk left by an interrupted
 * attempt is folded into the part so the next call resumes instead of
 * restarting from zero, a `416` discards the part for a clean from-zero retry,
 * and the part is promoted (or discarded) by the caller after its checksum.
 */

import type { AppLogger } from '@/Core/AppLogger';
import { InferenceModelDownloaderException } from '@/Exception';
import { HttpFileTransfer } from '@/InferenceModel/Installation/HttpFileTransfer';
import { DownloadTask, File } from 'expo-file-system';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

type MockFileState = { exists: boolean; size: number };
type MockProgress = { bytesWritten: number; totalBytes: number };
type MockTaskOptions = {
    headers?: Record<string, string>;
    sessionType?: string;
    onProgress?: (progress: MockProgress) => void;
};
type MockDownloadBehavior = (url: string, destination: File, options: MockTaskOptions) => Promise<File | null>;

jest.mock('expo-file-system', () => {
    const states = new Map<string, { exists: boolean; size: number }>();
    const reads = new Map<string, Uint8Array[]>();
    const stateOf = (uri: string): { exists: boolean; size: number } => {
        const existing = states.get(uri);
        if (existing !== undefined) {
            return existing;
        }
        const created = { exists: false, size: 0 };
        states.set(uri, created);

        return created;
    };

    class MockFile {
        static states = states;
        static reads = reads;
        public uri: string;
        public delete = jest.fn((): void => {
            const state = stateOf(this.uri);
            state.exists = false;
            state.size = 0;
        });
        public move = jest.fn(async (destination: MockFile, options?: { overwrite?: boolean }): Promise<void> => {
            const source = stateOf(this.uri);
            if (!source.exists) {
                throw new Error(`No mocked file to move at ${this.uri}`);
            }
            const target = stateOf(destination.uri);
            if (target.exists && options?.overwrite !== true) {
                throw new Error(`Destination already exists: ${destination.uri}`);
            }
            target.exists = true;
            target.size = source.size;
            source.exists = false;
            source.size = 0;
        });
        public write = jest.fn(async (bytes: Uint8Array, options?: { append?: boolean }): Promise<void> => {
            const state = stateOf(this.uri);
            state.exists = true;
            state.size = options?.append === true ? state.size + bytes.length : bytes.length;
        });
        public open = jest.fn(() => {
            const queue = [...(reads.get(this.uri) ?? [])];
            let index = 0;
            const handle = {
                readBytes: jest.fn(async (): Promise<Uint8Array> => {
                    const next = queue[index];
                    index += 1;

                    return next ?? new Uint8Array(0);
                }),
                close: jest.fn(),
            };

            return handle;
        });
        public parentDirectory = { exists: true, create: jest.fn() };

        constructor(uri: string) {
            this.uri = uri;
        }

        public get exists(): boolean {
            return stateOf(this.uri).exists;
        }

        public set exists(value: boolean) {
            stateOf(this.uri).exists = value;
        }

        public get size(): number {
            return stateOf(this.uri).size;
        }

        public set size(value: number) {
            stateOf(this.uri).size = value;
        }
    }

    class MockDirectory {
        public uri: string;

        constructor(uri: string) {
            this.uri = uri;
        }
    }

    class MockDownloadTask {
        static queue: MockDownloadBehavior[] = [];
        static fallback: MockDownloadBehavior | null = null;
        static instances: MockDownloadTask[] = [];
        public url: string;
        public destination: File;
        public options: MockTaskOptions;
        public release = jest.fn();
        public downloadAsync = jest.fn(async (): Promise<File | null> => {
            const behavior = MockDownloadTask.nextBehavior();

            return behavior(this.url, this.destination, this.options);
        });

        constructor(url: string, destination: File, options: MockTaskOptions) {
            this.url = url;
            this.destination = destination;
            this.options = options;
            MockDownloadTask.instances.push(this);
        }

        public static reset(): void {
            MockDownloadTask.queue = [];
            MockDownloadTask.fallback = null;
            MockDownloadTask.instances = [];
        }

        private static nextBehavior(): MockDownloadBehavior {
            const queued = MockDownloadTask.queue.shift();
            if (queued !== undefined) {
                return queued;
            }
            if (MockDownloadTask.fallback === null) {
                throw new Error('No mocked download behavior');
            }

            return MockDownloadTask.fallback;
        }
    }

    return { File: MockFile, Directory: MockDirectory, DownloadTask: MockDownloadTask };
});

const mockFileStates = (File as unknown as { states: Map<string, MockFileState> }).states;
const mockFileReads = (File as unknown as { reads: Map<string, Uint8Array[]> }).reads;
const mockDownloadTask = DownloadTask as unknown as {
    queue: MockDownloadBehavior[];
    fallback: MockDownloadBehavior | null;
    instances: Array<{ options: MockTaskOptions; release: jest.Mock }>;
    reset: () => void;
};

const makeLogger = (): AppLogger =>
    ({
        debug: jest.fn(),
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
    }) as unknown as AppLogger;

const makeDestination = (): File => new File('file://models/model.onnx');

const PART_URI = 'file://models/model.onnx.part';
const CHUNK_URI = 'file://models/model.onnx.chunk';
const MODEL_URL = 'https://models.example.com/model.onnx';

const setPart = (transfer: HttpFileTransfer, size: number): void => {
    transfer.partFile.exists = true;
    transfer.partFile.size = size;
};

const setChunk = (size: number): void => {
    const state = { exists: true, size };
    mockFileStates.set(CHUNK_URI, state);
};

const flush = async (): Promise<void> => {
    for (let index = 0; index < 8; index += 1) {
        await Promise.resolve();
    }
};

/** The native download writes into the destination it is given: every answer
 * materializes as that same mocked chunk file gaining its final size. */
const respondWithChunk = (chunkSize: number, reads: Uint8Array[] = []): void => {
    mockDownloadTask.fallback = async (_url, destination) => {
        destination.exists = true;
        destination.size = chunkSize;
        if (reads.length > 0) {
            mockFileReads.set(destination.uri, reads);
        }

        return destination;
    };
};

const respondOnceWithChunk = (chunkSize: number): void => {
    mockDownloadTask.queue.push(async (_url, destination) => {
        destination.exists = true;
        destination.size = chunkSize;

        return destination;
    });
};

const respondOnceWithFailure = (error: Error): void => {
    mockDownloadTask.queue.push(async () => {
        throw error;
    });
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('HttpFileTransfer', () => {
    let logger: AppLogger;

    beforeEach(() => {
        jest.clearAllMocks();
        mockFileStates.clear();
        mockFileReads.clear();
        mockDownloadTask.reset();
        logger = makeLogger();
    });

    it('downloads fresh into the chunk file through the background session without a Range header', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        respondWithChunk(1024);

        await transfer.download(MODEL_URL, 1024);

        expect(mockDownloadTask.instances).toHaveLength(1);
        const [instance] = mockDownloadTask.instances;
        expect(instance.options.headers).toBeUndefined();
        expect(instance.options.sessionType).toBe('background');
        expect(instance.release).toHaveBeenCalledTimes(1);
        expect(transfer.partFile.exists).toBe(true);
        expect(transfer.partFile.size).toBe(1024);
        expect(mockFileStates.get(CHUNK_URI)?.exists ?? false).toBe(false);
    });

    it('resumes with a Range header and appends the chunk to the part (206)', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        setPart(transfer, 300);
        respondWithChunk(700, [new Uint8Array(700)]);

        await transfer.download(MODEL_URL, 1000);

        expect(mockDownloadTask.instances[0].options.headers).toEqual({ Range: 'bytes=300-' });
        expect(transfer.partFile.size).toBe(1000);
        expect(transfer.partFile.write).toHaveBeenCalledWith(expect.any(Uint8Array), { append: true });
        expect(mockFileStates.get(CHUNK_URI)?.exists ?? false).toBe(false);
    });

    it('replaces the part when the server ignores the Range (200)', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        setPart(transfer, 300);
        respondWithChunk(1000);

        await transfer.download(MODEL_URL, 1000);

        expect(transfer.partFile.size).toBe(1000);
        expect(transfer.partFile.write).not.toHaveBeenCalled();
    });

    it('discards the part and restarts from zero on 416', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        setPart(transfer, 300);
        respondOnceWithFailure(new Error('UnableToDownload: the server responded with status 416'));
        respondWithChunk(1000);

        await transfer.download(MODEL_URL, 1000);

        expect(mockDownloadTask.instances).toHaveLength(2);
        expect(transfer.partFile.delete).toHaveBeenCalledTimes(1);
        expect(mockDownloadTask.instances[1].options.headers).toBeUndefined();
        expect(transfer.partFile.size).toBe(1000);
    });

    it('restarts from zero when the chunk size is unusable', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        setPart(transfer, 300);
        respondOnceWithChunk(500);
        respondWithChunk(1000);

        await transfer.download(MODEL_URL, 1000);

        expect(mockDownloadTask.instances).toHaveLength(2);
        expect(logger.warn).toHaveBeenCalledWith(
            '[HttpFileTransfer] unusable chunk size, the part must restart from zero',
            expect.anything(),
        );
        expect(transfer.partFile.size).toBe(1000);
    });

    it('keeps the partial chunk of an interrupted attempt so the next call resumes from it', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        mockDownloadTask.queue.push(async (_url, destination) => {
            destination.exists = true;
            destination.size = 300;
            throw new Error('network down');
        });
        respondWithChunk(700, [new Uint8Array(700)]);

        await expect(transfer.download(MODEL_URL, 1000)).rejects.toThrow(InferenceModelDownloaderException);
        expect(mockFileStates.get(CHUNK_URI)?.size).toBe(300);

        await transfer.download(MODEL_URL, 1000);

        expect(mockDownloadTask.instances[1].options.headers).toEqual({ Range: 'bytes=300-' });
        expect(transfer.partFile.size).toBe(1000);
    });

    it('throws the downloader exception after a single attempt when the failure is not range-recoverable', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        respondOnceWithFailure(new Error('network down'));

        await expect(transfer.download(MODEL_URL, 1024)).rejects.toThrow(InferenceModelDownloaderException);

        expect(mockDownloadTask.instances).toHaveLength(1);
    });

    it('discards an oversized part before downloading', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        setPart(transfer, 2000);
        respondWithChunk(1000);

        await transfer.download(MODEL_URL, 1000);

        expect(transfer.partFile.delete).toHaveBeenCalledTimes(1);
        expect(mockDownloadTask.instances[0].options.headers).toBeUndefined();
        expect(transfer.partFile.size).toBe(1000);
    });

    it('resumes from a partial chunk left without any part', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        setChunk(300);
        respondWithChunk(700, [new Uint8Array(700)]);

        await transfer.download(MODEL_URL, 1000);

        expect(mockDownloadTask.instances[0].options.headers).toEqual({ Range: 'bytes=300-' });
        expect(transfer.partFile.size).toBe(1000);
    });

    it('folds a partial chunk into the existing part before requesting the range', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        setPart(transfer, 300);
        setChunk(200);
        mockFileReads.set(CHUNK_URI, [new Uint8Array(200)]);
        respondWithChunk(500, [new Uint8Array(500)]);

        await transfer.download(MODEL_URL, 1000);

        expect(transfer.partFile.write).toHaveBeenCalledWith(expect.any(Uint8Array), { append: true });
        expect(mockDownloadTask.instances[0].options.headers).toEqual({ Range: 'bytes=500-' });
        expect(transfer.partFile.size).toBe(1000);
    });

    it('discards an unusable chunk and resumes from the valid part', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        setPart(transfer, 800);
        setChunk(400);
        respondWithChunk(200, [new Uint8Array(200)]);

        await transfer.download(MODEL_URL, 1000);

        expect(logger.warn).toHaveBeenCalledWith('[HttpFileTransfer] discarding an unusable chunk', {
            url: MODEL_URL,
            partSize: 800,
            chunkSize: 400,
            totalBytes: 1000,
        });
        expect(mockDownloadTask.instances[0].options.headers).toEqual({ Range: 'bytes=800-' });
        expect(transfer.partFile.size).toBe(1000);
    });

    it('skips the transfer when a complete part is already on disk', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        setPart(transfer, 1000);

        await transfer.download(MODEL_URL, 1000);

        expect(mockDownloadTask.instances).toHaveLength(0);
        expect(transfer.partFile.size).toBe(1000);
    });

    it('folds a completed chunk into the part without requesting the range again', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        setChunk(1000);

        await transfer.download(MODEL_URL, 1000);

        expect(mockDownloadTask.instances).toHaveLength(0);
        expect(transfer.partFile.exists).toBe(true);
        expect(transfer.partFile.size).toBe(1000);
    });

    it('reports resumed progress including the bytes already on disk', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        setPart(transfer, 300);
        let openGate: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => {
            openGate = resolve;
        });
        mockDownloadTask.fallback = async (_url, destination) => {
            await gate;
            destination.exists = true;
            destination.size = 700;
            mockFileReads.set(destination.uri, [new Uint8Array(700)]);

            return destination;
        };
        const onProgress = jest.fn();

        const pending = transfer.download(MODEL_URL, 1000, onProgress);
        await flush();
        mockDownloadTask.instances[0].options.onProgress?.({ bytesWritten: 350, totalBytes: 700 });
        openGate();
        await pending;

        expect(onProgress).toHaveBeenCalledWith(0.65);
    });

    describe('promote', () => {
        it('moves the verified part over the destination without erasing it first', async () => {
            const destination = makeDestination();
            destination.exists = true;
            destination.size = 10;
            const transfer = new HttpFileTransfer(destination, logger);
            setPart(transfer, 1024);

            await transfer.promote();

            expect(destination.delete).not.toHaveBeenCalled();
            expect(destination.exists).toBe(true);
            expect(destination.size).toBe(1024);
            expect(transfer.partFile.exists).toBe(false);
        });
    });

    describe('discard', () => {
        it('erases the part so a corrupted download is never reused', () => {
            const transfer = new HttpFileTransfer(makeDestination(), logger);
            setPart(transfer, 500);

            transfer.discard();

            expect(transfer.partFile.delete).toHaveBeenCalledTimes(1);
            expect(transfer.partFile.exists).toBe(false);
        });
    });
});
