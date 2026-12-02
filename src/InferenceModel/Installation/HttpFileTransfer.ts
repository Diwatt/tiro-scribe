import { File } from 'expo-file-system';
import type { AppLogger } from '@/Core/AppLogger';
import { FileEraser } from '@/Core/FileEraser';
import { InferenceModelDownloaderException } from '@/Exception';

/**
 * HttpFileTransfer – Downloads a file over HTTP into a `.part` file, resuming
 * from the bytes already on disk (`Range: bytes=N-`); the caller verifies the
 * part (ChecksumVerifier) and then promotes it to its final destination, so a
 * corrupted part is discarded and never promoted. A server that ignores the
 * Range sends the whole file again (200): the chunk then replaces the part
 * cleanly, and a `416` discards the part and restarts from zero. Everything
 * streams in bounded chunks - no whole-file buffer.
 */
export class HttpFileTransfer {
    /** Copy buffer of the part append: bounded memory on 900 MB models. */
    private static readonly COPY_CHUNK_BYTES = 4 * 1024 * 1024;
    /** A failed resume attempt falls back to one clean from-zero try. */
    private static readonly MAX_ATTEMPTS = 2;
    private static readonly PART_SUFFIX = '.part';
    private static readonly CHUNK_SUFFIX = '.chunk';
    private static readonly RANGE_NOT_SATISFIABLE = '416';

    public readonly partFile: File;

    public constructor(
        private readonly destinationFile: File,
        private readonly logger: AppLogger,
    ) {
        this.partFile = new File(`${destinationFile.uri}${HttpFileTransfer.PART_SUFFIX}`);
    }

    public async download(url: string, totalBytes: number, onProgress?: (progress: number) => void): Promise<void> {
        this.ensureParentDirectory();

        for (let attempt = 1; attempt <= HttpFileTransfer.MAX_ATTEMPTS; attempt += 1) {
            const resumeOffset = this.resumeOffsetOf(totalBytes);
            const chunkFile = this.chunkFile();
            FileEraser.eraseIfPresent(chunkFile);
            try {
                const isComplete = await this.isPartCompleted(url, chunkFile, totalBytes, resumeOffset, onProgress);
                if (isComplete) {
                    FileEraser.eraseIfPresent(chunkFile);

                    return;
                }
            } catch (error: unknown) {
                FileEraser.eraseIfPresent(chunkFile);
                const isLastAttempt = attempt === HttpFileTransfer.MAX_ATTEMPTS;
                if (isLastAttempt || !this.isRangeReset(error)) {
                    throw new InferenceModelDownloaderException(
                        `Download failed: ${HttpFileTransfer.getMessageOf(error)}`,
                    );
                }
                this.logger.warn('[HttpFileTransfer] discarding the part and restarting from zero', {
                    url,
                    attempt,
                    message: HttpFileTransfer.getMessageOf(error),
                });
            }

            // the part is stale for this attempt: the clean restart erases it
            FileEraser.eraseIfPresent(this.partFile);
        }

        throw new InferenceModelDownloaderException(
            `Download did not complete after ${HttpFileTransfer.MAX_ATTEMPTS} attempts: ${url}`,
        );
    }

    /** Replaces the destination with the verified part: one native overwrite
     * move (atomic rename on the same volume), so the previous bundle survives
     * a failed move. */
    public async promote(): Promise<void> {
        await this.partFile.move(this.destinationFile, { overwrite: true });
    }

    /** Never reuse a part the checksum rejected. */
    public discard(): void {
        FileEraser.eraseIfPresent(this.partFile);
    }

    /** Downloads the remaining bytes into the chunk file: true when the part
     * is complete, false when the attempt must restart from zero (the server
     * sent an unusable answer for the range). */
    private async isPartCompleted(
        url: string,
        chunkFile: File,
        totalBytes: number,
        resumeOffset: number,
        onProgress?: (progress: number) => void,
    ): Promise<boolean> {
        const headers = resumeOffset > 0 ? { Range: `bytes=${resumeOffset}-` } : undefined;
        const downloaded = await File.downloadFileAsync(url, chunkFile, {
            headers,
            idempotent: true,
            onProgress: ({ bytesWritten, totalBytes: downloadedTotal }) => {
                onProgress?.(HttpFileTransfer.progressOf(resumeOffset, bytesWritten, downloadedTotal, totalBytes));
            },
        });

        if (downloaded.size === totalBytes) {
            // the server sent the whole file (fresh download, or 200 OK where
            // the Range was ignored): the chunk replaces the part cleanly,
            // byte 0 to totalBytes
            await downloaded.move(this.partFile, { overwrite: true });

            return true;
        }
        if (resumeOffset + downloaded.size !== totalBytes) {
            this.logger.warn('[HttpFileTransfer] unusable chunk size, the part must restart from zero', {
                url,
                resumeOffset,
                chunkSize: downloaded.size,
                totalBytes,
            });

            return false;
        }

        await this.appendChunkToPart(downloaded);

        return true;
    }

    /** Appends the chunk to the part through a bounded-memory handle loop:
     * never more than COPY_CHUNK_BYTES in the JS heap. */
    private async appendChunkToPart(chunk: File): Promise<void> {
        const handle = chunk.open();
        try {
            let bytes = await handle.readBytes(HttpFileTransfer.COPY_CHUNK_BYTES);
            while (bytes.length > 0) {
                await this.partFile.write(bytes, { append: true });
                bytes = await handle.readBytes(HttpFileTransfer.COPY_CHUNK_BYTES);
            }
        } finally {
            handle.close();
        }
    }

    /** The byte offset a resume may start from: an empty, oversized or
     * complete-but-unverified part can never be trusted, so it is erased. */
    private resumeOffsetOf(totalBytes: number): number {
        if (!this.partFile.exists) {
            return 0;
        }
        const partSize = this.partFile.size;
        if (partSize > 0 && partSize < totalBytes) {
            return partSize;
        }
        this.logger.info('[HttpFileTransfer] discarding an unusable part', {
            partUri: this.partFile.uri,
            partSize,
        });
        FileEraser.eraseIfPresent(this.partFile);

        return 0;
    }

    /** True when the failure means the ranged attempt was refused (416): a
     * clean from-zero download has a chance to succeed where it failed. */
    private isRangeReset(error: unknown): boolean {
        return HttpFileTransfer.getMessageOf(error).includes(HttpFileTransfer.RANGE_NOT_SATISFIABLE);
    }

    private static progressOf(
        resumeOffset: number,
        bytesWritten: number,
        downloadedTotal: number,
        totalBytes: number,
    ): number {
        if (downloadedTotal <= 0) {
            return 0;
        }
        const overallBytes = resumeOffset + bytesWritten;

        return Math.min(overallBytes / totalBytes, 0.99);
    }

    private static getMessageOf(error: unknown): string {
        return error instanceof Error ? error.message : String(error);
    }

    private chunkFile(): File {
        return new File(`${this.destinationFile.uri}${HttpFileTransfer.CHUNK_SUFFIX}`);
    }

    private ensureParentDirectory(): void {
        const parentDir = this.destinationFile.parentDirectory;
        if (parentDir && !parentDir.exists) {
            parentDir.create();
        }
    }
}
