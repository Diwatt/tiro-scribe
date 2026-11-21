import type { DecryptedChunk } from './DecryptedChunk';
import type { RecordingStatus } from './RecordingStatus';

/**
 * Shape of the native SecureRecorder Expo module API.
 * Used by the forwarding object in SecureRecorderModule and by NativeModuleProxy.
 */
export interface NativeSecureRecorderModule {
    start(sessionId: string): Promise<string>;
    pause(): Promise<string>;
    resume(): Promise<string>;
    stop(): Promise<string>;
    getStatus(): Promise<RecordingStatus>;
    hasPermission(): Promise<boolean>;
    /** DEV ONLY: replays a 16 kHz mono 16-bit PCM wav through the real
     *  recording path (Session, encryption and Pipeline unchanged). The release
     *  build registers the function too but refuses with INITIALIZATION_FAILED. */
    installSyntheticMicrophone(wavPath: string, playbackSpeed: number): Promise<void>;
    /** DEV ONLY: restores the microphone after installSyntheticMicrophone. */
    uninstallSyntheticMicrophone(): Promise<void>;
    openDecryptedStream(encryptedPath: string): Promise<string>;
    readNextChunk(readerId: string): Promise<DecryptedChunk>;
    closeDecryptedStream(readerId: string): Promise<void>;
    encryptFile(inputPath: string, outputPath: string, offsetBytes: number): Promise<string>;
    encryptBytes(data: Uint8Array, outputPath: string): Promise<string>;
    addListener<TEventPayload = unknown>(
        event: string,
        listener: (data: TEventPayload) => void,
    ): Promise<{ remove: () => void }>;
    removeAllListeners(event?: string): Promise<void>;
}
