import type { RecordedFile } from '../RecordedFile';
import type { DecryptedChunk } from './DecryptedChunk';
import type { LivePcmChunk } from './LivePcmChunk';
import type { RecordingStatus } from './RecordingStatus';
import type { RecordedAudio } from './SecureRecorderModule';

/**
 * Interface for native recorder module operations.
 * Enables dependency inversion and testability.
 */
export interface NativeRecorderModule {
    start(sessionId: string): Promise<string>;
    pause(): Promise<RecordedAudio>;
    resume(): Promise<string>;
    stop(): Promise<RecordedAudio>;
    getStatus(): Promise<RecordingStatus>;
    hasPermission(): Promise<boolean>;
    /** The audio duration an encrypted recording actually carries, in
     * milliseconds, walked from its sealed frames without decrypting. */
    measureRecordedAudio(encryptedPath: string): Promise<number>;
    /** The `<prefix>*.dat` recorded files of the recording directory, by their
     * size on disk. */
    getRecordedFiles(prefix: string): Promise<Record<string, number>>;
    openDecryptedStream(encryptedPath: string): Promise<string>;
    readNextChunk(readerId: string): Promise<DecryptedChunk>;
    closeDecryptedStream(readerId: string): Promise<void>;
    startLivePcmStream(): Promise<string>;
    readLivePcmChunk(streamId: string): Promise<LivePcmChunk>;
    stopLivePcmStream(streamId: string): Promise<void>;
    addListener<TEventPayload = unknown>(
        event: string,
        listener: (data: TEventPayload) => void,
    ): Promise<{ remove: () => void }>;
}
