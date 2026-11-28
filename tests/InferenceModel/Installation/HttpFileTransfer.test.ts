/**
 * HttpFileTransfer tests.
 *
 * Tests the Range resume flow of the native download (Expo 55's
 * File.downloadFileAsync): a `.part` file accumulates the bytes, a `.chunk`
 * file receives the ranged answer (206) or the whole file (200 fallback), a
 * `416` discards the part for a clean from-zero retry, and the part is
 * promoted (or discarded) by the caller after its checksum.
 *
 * onProgress is passed through but silently ignored by v55.0.19 at runtime.
 */

import type { AppLogger } from '@/Core/AppLogger';
import { InferenceModelDownloaderException } from '@/Exception';
import { HttpFileTransfer } from '@/InferenceModel/Installation/HttpFileTransfer';
import { File } from 'expo-file-system';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

type MockFileInstance = {
    uri: string;
    exists: boolean;
    size: number;
    delete: jest.Mock;
    move: jest.Mock;
    write: jest.Mock;
    open: jest.Mock;
};

jest.mock('expo-file-system', () => {
    class MockFile {
        static byUri = new Map<string, MockFile>();
        static downloadFileAsync = jest.fn();
        uri: string;
        exists = false;
        size = 0;
        // SAFETY: a real delete leaves no file behind, so a later resume reads
        // exists = false - a moved file keeps its mock state (move is passive)
        delete = jest.fn(function (this: MockFile) {
            this.exists = false;
            this.size = 0;
        });
        move = jest.fn();
        write = jest.fn(async () => {});
        open = jest.fn(() => {
            throw new Error('open() not stubbed for this file');
        });
        parentDirectory = { exists: true, create: jest.fn() };

        constructor(uri: string) {
            this.uri = uri;
            MockFile.byUri.set(uri, this);
        }
    }
    class MockDirectory {
        uri: string;
        constructor(uri: string) {
            this.uri = uri;
        }
    }
    return { File: MockFile, Directory: MockDirectory };
});

const mockFileByUri = (uri: string): MockFileInstance => {
    const file = (File as unknown as { byUri: Map<string, MockFileInstance> }).byUri.get(uri);
    if (!file) {
        throw new Error(`No mocked File instance for ${uri}`);
    }

    return file;
};

let mockDownloadFileAsync: jest.Mock;

const makeLogger = (): AppLogger =>
    ({
        debug: jest.fn(),
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
    }) as unknown as AppLogger;

const makeDestination = (): File => new File('file://models/model.onnx');

const setPart = (transfer: HttpFileTransfer, size: number): void => {
    const part = transfer.partFile as unknown as { exists: boolean; size: number };
    part.exists = true;
    part.size = size;
};

const openWith = (file: MockFileInstance, reads: Uint8Array[]): void => {
    const handle = {
        readBytes: jest.fn(),
        close: jest.fn(),
    };
    for (const bytes of reads) {
        handle.readBytes.mockResolvedValueOnce(bytes);
    }
    handle.readBytes.mockResolvedValueOnce(new Uint8Array(0));
    file.open.mockImplementation(() => handle);
};

/** The native download writes into the destination it is given: every answer
 * materializes as that same mocked chunk file gaining its final size. */
const respondWithChunk = (chunkSize: number, reads: Uint8Array[] = []): void => {
    mockDownloadFileAsync.mockImplementation(async (_url: unknown, destination: File): Promise<File> => {
        const chunk = destination as unknown as MockFileInstance;
        chunk.exists = true;
        chunk.size = chunkSize;
        if (reads.length > 0) {
            openWith(chunk, reads);
        }

        return destination;
    });
};

const respondOnceWithChunk = (chunkSize: number): void => {
    mockDownloadFileAsync.mockImplementationOnce(async (_url: unknown, destination: File): Promise<File> => {
        const chunk = destination as unknown as MockFileInstance;
        chunk.exists = true;
        chunk.size = chunkSize;

        return destination;
    });
};

const CHUNK_URI = 'file://models/model.onnx.chunk';
const MODEL_URL = 'https://models.example.com/model.onnx';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('HttpFileTransfer', () => {
    let logger: AppLogger;

    beforeEach(() => {
        jest.clearAllMocks();
        (File as unknown as { byUri: Map<string, unknown> }).byUri.clear();
        mockDownloadFileAsync = (File as unknown as { downloadFileAsync: jest.Mock }).downloadFileAsync;
        logger = makeLogger();
    });

    it('downloads fresh into the chunk file without a Range header', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        respondWithChunk(1024);

        await transfer.download(MODEL_URL, 1024);

        const [url, chunkDestination, options] = mockDownloadFileAsync.mock.lastCall;
        expect(url).toBe(MODEL_URL);
        expect((chunkDestination as MockFileInstance).uri).toBe(CHUNK_URI);
        expect(options).toMatchObject({ idempotent: true });
        expect(options.headers).toBeUndefined();
        const downloaded = mockFileByUri(CHUNK_URI);
        expect(downloaded.move).toHaveBeenCalledWith(transfer.partFile, { overwrite: true });
        expect(downloaded.delete).toHaveBeenCalledTimes(1);
    });

    it('resumes with a Range header and appends the chunk to the part (206)', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        setPart(transfer, 300);
        respondWithChunk(700, [new Uint8Array(700)]);

        await transfer.download(MODEL_URL, 1000);

        const [, , options] = mockDownloadFileAsync.mock.lastCall;
        expect(options.headers).toEqual({ Range: 'bytes=300-' });
        expect(mockFileByUri(CHUNK_URI).move).not.toHaveBeenCalled();
        expect(transfer.partFile.write).toHaveBeenCalledWith(expect.any(Uint8Array), { append: true });
        expect(mockFileByUri(CHUNK_URI).delete).toHaveBeenCalledTimes(1);
    });

    it('replaces the part when the server ignores the Range (200)', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        setPart(transfer, 300);
        respondWithChunk(1000);

        await transfer.download(MODEL_URL, 1000);

        expect(mockFileByUri(CHUNK_URI).move).toHaveBeenCalledWith(transfer.partFile, { overwrite: true });
        expect(transfer.partFile.write).not.toHaveBeenCalled();
    });

    it('discards the part and restarts from zero on 416', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        setPart(transfer, 300);
        mockDownloadFileAsync.mockRejectedValueOnce(
            new Error('UnableToDownload: the server responded with status 416'),
        );
        respondWithChunk(1000);

        await transfer.download(MODEL_URL, 1000);

        expect(mockDownloadFileAsync).toHaveBeenCalledTimes(2);
        expect(transfer.partFile.delete).toHaveBeenCalledTimes(1);
        const [, , retryOptions] = mockDownloadFileAsync.mock.lastCall;
        expect(retryOptions.headers).toBeUndefined();
        expect(mockFileByUri(CHUNK_URI).move).toHaveBeenCalledWith(transfer.partFile, { overwrite: true });
    });

    it('restarts from zero when the chunk size is unusable', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        setPart(transfer, 300);
        respondOnceWithChunk(500);
        respondWithChunk(1000);

        await transfer.download(MODEL_URL, 1000);

        expect(mockDownloadFileAsync).toHaveBeenCalledTimes(2);
        expect(logger.warn).toHaveBeenCalledWith(
            '[HttpFileTransfer] unusable chunk size, the part must restart from zero',
            expect.anything(),
        );
        expect(mockFileByUri(CHUNK_URI).move).toHaveBeenCalledWith(transfer.partFile, { overwrite: true });
    });

    it('throws the downloader exception after a single attempt when the failure is not range-recoverable', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        mockDownloadFileAsync.mockRejectedValueOnce(new Error('network down'));

        await expect(transfer.download(MODEL_URL, 1024)).rejects.toThrow(InferenceModelDownloaderException);

        expect(mockDownloadFileAsync).toHaveBeenCalledTimes(1);
    });

    it('discards an oversized or complete-but-unverified part before downloading', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        setPart(transfer, 2000);
        respondWithChunk(1000);

        await transfer.download(MODEL_URL, 1000);

        expect(transfer.partFile.delete).toHaveBeenCalledTimes(1);
        const [, , options] = mockDownloadFileAsync.mock.lastCall;
        expect(options.headers).toBeUndefined();
    });

    it('reports resumed progress including the bytes already on disk', async () => {
        const transfer = new HttpFileTransfer(makeDestination(), logger);
        setPart(transfer, 300);
        respondWithChunk(700, [new Uint8Array(700)]);
        const onProgress = jest.fn();

        const pending = transfer.download(MODEL_URL, 1000, onProgress);
        const progressHandler = mockDownloadFileAsync.mock.lastCall[2].onProgress as (data: {
            bytesWritten: number;
            totalBytes: number;
        }) => void;
        progressHandler({ bytesWritten: 350, totalBytes: 700 });
        await pending;

        expect(onProgress).toHaveBeenCalledWith(0.65);
    });

    describe('promote', () => {
        it('moves the verified part over the destination without erasing it first', async () => {
            const destination = makeDestination();
            destination.exists = true;
            const transfer = new HttpFileTransfer(destination, logger);
            setPart(transfer, 1024);

            await transfer.promote();

            expect(destination.delete).not.toHaveBeenCalled();
            expect(transfer.partFile.move).toHaveBeenCalledWith(destination, { overwrite: true });
        });
    });

    describe('discard', () => {
        it('erases the part so a corrupted download is never reused', () => {
            const transfer = new HttpFileTransfer(makeDestination(), logger);
            setPart(transfer, 500);

            transfer.discard();

            expect(transfer.partFile.delete).toHaveBeenCalledTimes(1);
        });
    });
});
