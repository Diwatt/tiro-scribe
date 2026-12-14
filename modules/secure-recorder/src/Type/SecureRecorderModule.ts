import type { DecryptedChunk } from './DecryptedChunk';
import type { LivePcmChunk } from './LivePcmChunk';
import type { RecordingStatus } from './RecordingStatus';

/** What a completed stop hands back: the encrypted file and the audio duration
 * it actually carries, measured by the native encryption stream. */
export interface RecordedAudio {
    filePath: string;
    measuredDurationMs: number;
}

/**
 * Shape of the native SecureRecorder Expo module API.
 * Used by the forwarding object in SecureRecorderModule and by NativeModuleProxy.
 */
export interface NativeSecureRecorderModule {
    start(sessionId: string): Promise<string>;
    pause(): Promise<RecordedAudio>;
    resume(): Promise<string>;
    stop(): Promise<RecordedAudio>;
    getStatus(): Promise<RecordingStatus>;
    hasPermission(): Promise<boolean>;
    /** DEV ONLY: replays a 16 kHz mono 16-bit PCM wav through the real
     *  recording path (Session, encryption and Pipeline unchanged). The release
     *  build registers the function too but refuses with INITIALIZATION_FAILED. */
    installSyntheticMicrophone(wavPath: string, playbackSpeed: number): Promise<void>;
    /** DEV ONLY: restores the microphone after installSyntheticMicrophone. */
    uninstallSyntheticMicrophone(): Promise<void>;
    /** DEV ONLY: suspends until the installed replay exhausts its file. The
     *  release build registers the function too but refuses with
     *  INITIALIZATION_FAILED. */
    waitForSyntheticExhaustion(): Promise<void>;
    /** The audio duration an encrypted recording actually carries, in
     * milliseconds, walked from its sealed frames without decrypting. */
    measureRecordedAudio(encryptedPath: string): Promise<number>;
    /** The `<prefix>*.dat` recorded files of the recording directory, by their
     * size on disk. */
    getRecordedFiles(prefix: string): Promise<Record<string, number>>;
    /** Shreds an encrypted recording off the disk (zeroed before unlink); a
     * no-op when the file is already gone. */
    destroy(encryptedPath: string): Promise<void>;
    openDecryptedStream(encryptedPath: string): Promise<string>;
    readNextChunk(readerId: string): Promise<DecryptedChunk>;
    closeDecryptedStream(readerId: string): Promise<void>;
    startLivePcmStream(): Promise<string>;
    readLivePcmChunk(streamId: string): Promise<LivePcmChunk>;
    stopLivePcmStream(streamId: string): Promise<void>;
    encryptFile(inputPath: string, outputPath: string, offsetBytes: number): Promise<string>;
    encryptBytes(data: Uint8Array, outputPath: string): Promise<string>;
    addListener<TEventPayload = unknown>(
        event: string,
        listener: (data: TEventPayload) => void,
    ): Promise<{ remove: () => void }>;
    removeAllListeners(event?: string): Promise<void>;
}
