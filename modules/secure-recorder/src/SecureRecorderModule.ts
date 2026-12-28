import type { DecryptedChunk, NativeSecureRecorderModule, RecordedAudio, RecordingStatus } from './Type';
import type { LivePcmChunk } from './Type/LivePcmChunk';

export type { DecryptedChunk, RecordedAudio, RecordingStatus, VoiceLevelEvent } from './Type';

class NativeSecureRecorder implements NativeSecureRecorderModule {
    private _nativeModule: NativeSecureRecorderModule | null = null;

    // Lazily loads the native module via await import() to prevent PlatformConstants
    // TurboModule crash during module evaluation. Cached after first call.
    private async getNativeModule(): Promise<NativeSecureRecorderModule> {
        if (this._nativeModule == null) {
            try {
                const { requireNativeModule } = await import('expo-modules-core');
                this._nativeModule = requireNativeModule('SecureRecorder');
            } catch (err) {
                const original = err instanceof Error ? err.message : String(err);
                throw new Error(
                    `SecureRecorder native module unavailable. ` +
                        `Make sure you are running a development build or a standalone ` +
                        `app (npx expo run:ios / run:android or an EAS build), ` +
                        `not Expo Go.\n` +
                        `Original error: ${original}`,
                );
            }

            if (!this._nativeModule) {
                throw new Error('SecureRecorder native module initialization failed unexpectedly.');
            }
        }

        return this._nativeModule;
    }

    public async start(sessionId: string): Promise<string> {
        return this.getNativeModule().then((nativeModule) => nativeModule.start(sessionId));
    }

    public async pause(): Promise<RecordedAudio> {
        return this.getNativeModule().then((nativeModule) => nativeModule.pause());
    }

    public async resume(): Promise<string> {
        return this.getNativeModule().then((nativeModule) => nativeModule.resume());
    }

    public async stop(): Promise<RecordedAudio> {
        return this.getNativeModule().then((nativeModule) => nativeModule.stop());
    }

    public async getStatus(): Promise<RecordingStatus> {
        return this.getNativeModule().then((nativeModule) => nativeModule.getStatus());
    }

    public async hasPermission(): Promise<boolean> {
        return this.getNativeModule().then((nativeModule) => nativeModule.hasPermission());
    }

    /** DEV ONLY: see NativeSecureRecorderModule.installSyntheticMicrophone. */
    public async installSyntheticMicrophone(wavPath: string, playbackSpeed: number): Promise<void> {
        return this.getNativeModule().then((nativeModule) =>
            nativeModule.installSyntheticMicrophone(wavPath, playbackSpeed),
        );
    }

    /** DEV ONLY: see NativeSecureRecorderModule.uninstallSyntheticMicrophone. */
    public async uninstallSyntheticMicrophone(): Promise<void> {
        return this.getNativeModule().then((nativeModule) => nativeModule.uninstallSyntheticMicrophone());
    }

    /** DEV ONLY: see NativeSecureRecorderModule.waitForSyntheticExhaustion. */
    public async waitForSyntheticExhaustion(): Promise<void> {
        return this.getNativeModule().then((nativeModule) => nativeModule.waitForSyntheticExhaustion());
    }

    /** The audio duration an encrypted recording actually carries, in
     * milliseconds, walked from its sealed frames without decrypting. */
    public async measureRecordedAudio(encryptedPath: string): Promise<number> {
        return this.getNativeModule().then((nativeModule) => nativeModule.measureRecordedAudio(encryptedPath));
    }

    /** Shreds an encrypted recording off the disk (zeroed before unlink); a
     * no-op when the file is already gone. */
    public async destroy(encryptedPath: string): Promise<void> {
        return this.getNativeModule().then((nativeModule) => nativeModule.destroy(encryptedPath));
    }

    /** The `<prefix>*.dat` recorded files of the recording directory, by their
     * size on disk. */
    public async getRecordedFiles(prefix: string): Promise<Record<string, number>> {
        return this.getNativeModule().then((nativeModule) => nativeModule.getRecordedFiles(prefix));
    }

    public async openDecryptedStream(encryptedPath: string): Promise<string> {
        return this.getNativeModule().then((nativeModule) => nativeModule.openDecryptedStream(encryptedPath));
    }

    public async readNextChunk(readerId: string): Promise<DecryptedChunk> {
        return this.getNativeModule().then((nativeModule) => nativeModule.readNextChunk(readerId));
    }

    public async closeDecryptedStream(readerId: string): Promise<void> {
        return this.getNativeModule().then((nativeModule) => nativeModule.closeDecryptedStream(readerId));
    }

    public async startLivePcmStream(): Promise<string> {
        return this.getNativeModule().then((nativeModule) => nativeModule.startLivePcmStream());
    }

    public async readLivePcmChunk(streamId: string): Promise<LivePcmChunk> {
        return this.getNativeModule().then((nativeModule) => nativeModule.readLivePcmChunk(streamId));
    }

    public async stopLivePcmStream(streamId: string): Promise<void> {
        return this.getNativeModule().then((nativeModule) => nativeModule.stopLivePcmStream(streamId));
    }

    public async encryptFile(inputPath: string, outputPath: string, offsetBytes = 0): Promise<string> {
        return this.getNativeModule().then((nativeModule) =>
            nativeModule.encryptFile(inputPath, outputPath, offsetBytes),
        );
    }

    public async encryptBytes(data: Uint8Array, outputPath: string): Promise<string> {
        return this.getNativeModule().then((nativeModule) => nativeModule.encryptBytes(data, outputPath));
    }

    public async addListener<TEventPayload = unknown>(
        event: string,
        listener: (data: TEventPayload) => void,
    ): Promise<{ remove: () => void }> {
        return this.getNativeModule().then((nativeModule) => nativeModule.addListener(event, listener));
    }

    public async removeAllListeners(event?: string): Promise<void> {
        return this.getNativeModule().then((nativeModule) => nativeModule.removeAllListeners(event));
    }
}

export const SecureRecorderModule = new NativeSecureRecorder();

export default SecureRecorderModule;
