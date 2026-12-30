import { DownloadTask, File } from 'expo-file-system';
import type { AppLogger } from '@/Core/AppLogger';
import { FileEraser } from '@/Core/FileEraser';
import { ErrorMessage, InferenceModelDownloaderException } from '@/Exception';

/**
 * HttpFileTransfer – Downloads a file over HTTP into a `.part` file, resuming
 * from the bytes already on disk (`Range: bytes=N-`); the caller verifies the
 * part (ChecksumVerifier) and then promotes it to its final destination, so a
 * corrupted part is discarded and never promoted. The transfer rides Expo's
 * background download task on iOS, so a suspended app keeps downloading. A
 * server that ignores the Range sends the whole file again (200): the chunk
 * then replaces the part cleanly, and a `416` discards the part and restarts
 * from zero. Everything streams in bounded chunks - no whole-file buffer.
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
            const resumeOffset = await this.recoverResumeOffset(url, totalBytes);
            if (resumeOffset === totalBytes) {
                // a previous attempt left a complete part: the caller verifies it
                return;
            }
            const chunkFile = this.chunkFile();
            try {
                const isComplete = await this.isPartCompleted(url, chunkFile, totalBytes, resumeOffset, onProgress);
                if (isComplete) {
                    FileEraser.eraseIfPresent(chunkFile);

                    return;
                }
            } catch (error: unknown) {
                const isLastAttempt = attempt === HttpFileTransfer.MAX_ATTEMPTS;
                if (isLastAttempt || !this.isRangeReset(error)) {
                    // the partial chunk stays on disk: the next call resumes from it
                    throw new InferenceModelDownloaderException(
                        `Download failed: ${ErrorMessage.describe(error)}`,
                    );
                }
                this.logger.warn('[HttpFileTransfer] discarding the part and restarting from zero', {
                    url,
                    attempt,
                    message: ErrorMessage.describe(error),
                });
            }

            // the part is stale for this attempt: the clean restart erases both
            FileEraser.eraseIfPresent(this.partFile);
            FileEraser.eraseIfPresent(this.chunkFile());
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
        FileEraser.eraseIfPresent(this.chunkFile());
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
        const task = new DownloadTask(url, chunkFile, {
            headers,
            sessionType: 'background',
            onProgress: ({ bytesWritten, totalBytes: downloadedTotal }) => {
                onProgress?.(HttpFileTransfer.getProgress(resumeOffset, bytesWritten, downloadedTotal, totalBytes));
            },
        });
        let downloaded: File | null;
        try {
            downloaded = await task.downloadAsync();
        } finally {
            task.release();
        }
        if (downloaded === null) {
            throw new InferenceModelDownloaderException(`Download interrupted before completion: ${url}`);
        }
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

    /** The byte offset a resume may start from: the part plus the bytes of a
     * partial chunk, folded into the part before the ranged request. */
    private async recoverResumeOffset(url: string, totalBytes: number): Promise<number> {
        const partSize = this.getPartSize(url, totalBytes);
        const chunkFile = this.chunkFile();
        if (!chunkFile.exists) {
            return partSize;
        }
        const chunkSize = chunkFile.size;
        if (chunkSize <= 0 || partSize + chunkSize > totalBytes) {
            this.logger.warn('[HttpFileTransfer] discarding an unusable chunk', {
                url,
                partSize,
                chunkSize,
                totalBytes,
            });
            FileEraser.eraseIfPresent(chunkFile);

            return partSize;
        }
        if (partSize === 0) {
            await chunkFile.move(this.partFile, { overwrite: true });

            return chunkSize;
        }
        await this.appendChunkToPart(chunkFile);
        FileEraser.eraseIfPresent(chunkFile);

        return partSize + chunkSize;
    }

    /** The bytes of a valid part: an oversized part can never be trusted and is
     * erased together with the chunk whose base offset it carried. */
    private getPartSize(url: string, totalBytes: number): number {
        if (!this.partFile.exists) {
            return 0;
        }
        const partSize = this.partFile.size;
        if (partSize > 0 && partSize <= totalBytes) {
            return partSize;
        }
        this.logger.info('[HttpFileTransfer] discarding an unusable part', {
            url,
            partUri: this.partFile.uri,
            partSize,
        });
        FileEraser.eraseIfPresent(this.partFile);
        FileEraser.eraseIfPresent(this.chunkFile());

        return 0;
    }

    /** True when the failure means the ranged attempt was refused (416): a
     * clean from-zero download has a chance to succeed where it failed. */
    private isRangeReset(error: unknown): boolean {
        return ErrorMessage.describe(error).includes(HttpFileTransfer.RANGE_NOT_SATISFIABLE);
    }

    private static getProgress(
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
