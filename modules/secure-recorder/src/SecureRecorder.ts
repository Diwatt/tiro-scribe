import type { EventSubscription } from 'expo-modules-core';
import { DecryptedStreamReader } from './DecryptedStreamReader';
import { ErrorCode } from './ErrorCode';
import { ErrorNormalizer } from './ErrorNormalizer';
import { LivePcmStreamReader } from './LivePcmStreamReader';
import { PermissionManager } from './PermissionManager';
import { RecordedFile } from './RecordedFile';
import { RecorderState } from './RecorderState';
import { type RecordedAudio, type RecordingStatus, SecureRecorderModule } from './SecureRecorderModule';
import type {
    EventEmitter,
    NativeRecorderModule,
    SecureRecorderError,
    StatusChangeEvent,
    VoiceLevelEvent,
} from './Type';

// Re-export for convenience
export type { DecryptedChunk } from './SecureRecorderModule';

/**
 * Secure audio recorder with streaming AES-256-GCM encryption.
 * Audio data is encrypted in real-time before being written to disk.
 *
 * Follows MediaRecorder API patterns for consistency with web standards.
 *
 * @example
 * ```typescript
 * const recorder = new SecureRecorder('session-123');
 * await recorder.init();
 *
 * recorder.onstatuschange = (event) => {
 *   console.log('State:', event.state);
 * };
 *
 * recorder.onerror = (error) => {
 *   console.error('Error:', error);
 * };
 *
 * await recorder.start();
 * // ... recording ...
 * const { filePath, measuredDurationMs } = await recorder.stop();
 * ```
 */
export class SecureRecorder {
    private readonly errorNormalizer = new ErrorNormalizer();
    private readonly subscriptions: EventSubscription[] = [];
    private readonly _sessionId: string;
    private _state: RecorderState = RecorderState.Inactive;
    private _filePath: string | null = null;

    // Built once: the permission callback lazy-imports expo-audio so module
    // evaluation never initializes expo-audio before the native registry is ready.
    private static readonly permissionManager = new PermissionManager(SecureRecorderModule, async () => {
        const { requestRecordingPermissionsAsync } = await import('expo-audio');
        return await requestRecordingPermissionsAsync();
    });

    /**
     * Event handler called when recording status changes.
     * Similar to MediaRecorder.onstart, onstop, etc.
     */
    public onstatuschange: ((event: StatusChangeEvent) => void) | null = null;

    /**
     * Event handler called when a recording error occurs.
     * Similar to MediaRecorder.onerror.
     */
    public onerror: ((error: SecureRecorderError) => void) | null = null;

    /**
     * Event handler called with the microphone RMS level in dBFS (~30 Hz).
     * Only the level number is emitted - never audio samples.
     */
    public onlevelchange: ((event: VoiceLevelEvent) => void) | null = null;

    /**
     * Creates a new SecureRecorder instance.
     *
     * Uses dependency injection for testability and flexibility.
     * Defaults to real implementations if not provided.
     *
     * @param sessionId - Unique identifier for the recording session. File will be named `{sessionId}.dat`
     * @param nativeModule - Native module implementation (defaults to SecureRecorderModule)
     * @param eventEmitter - Event emitter implementation (defaults to SecureRecorderEventEmitter)
     */
    public constructor(
        sessionId: string,
        private readonly nativeModule: NativeRecorderModule = SecureRecorderModule,
        private readonly eventEmitter: EventEmitter = SecureRecorderModule,
    ) {
        // Validate session ID
        if (!sessionId || sessionId.trim().length === 0) {
            throw this.createError(ErrorCode.InvalidSessionId, 'Session ID cannot be empty');
        }

        this._sessionId = sessionId;

        // Event subscription moved to initialize() since addListener is now async
    }

    /**
     * Initialize the recorder by synchronizing state with the native module.
     * Call this method after creating a new SecureRecorder instance.
     *
     * @example
     * ```typescript
     * const recorder = new SecureRecorder('session-123');
     * await recorder.initialize();
     * ```
     */
    public async initialize(): Promise<void> {
        if (this.subscriptions.length === 0) {
            const statusSubscription = await this.eventEmitter.addListener(
                'onRecordingStatusChanged',
                (status: RecordingStatus) => {
                    this.updateStateFromStatus(status);
                },
            );
            const voiceLevelSubscription = await this.eventEmitter.addListener(
                'onVoiceLevelChanged',
                (event: VoiceLevelEvent) => {
                    this.onlevelchange?.(event);
                },
            );
            this.subscriptions.push(statusSubscription, voiceLevelSubscription);
        }

        await this.syncState();
    }

    /**
     * Current recording state.
     * - INACTIVE: Not recording, ready to start
     * - RECORDING: Currently recording
     * - STOPPED: Recording completed or stopped
     */
    public get state(): RecorderState {
        return this._state;
    }

    /**
     * Whether a recording is currently active.
     * Computed from state property.
     */
    public get recording(): boolean {
        return this.state === RecorderState.Recording;
    }

    /**
     * Current session ID.
     */
    public get sessionId(): string {
        return this._sessionId;
    }

    /**
     * Path to the encrypted recording file, or null if not recording/stopped.
     */
    public get filePath(): string | null {
        return this._filePath;
    }

    /**
     * Starts recording audio with streaming encryption.
     *
     * @throws {SecureRecorderError} If recording fails, permission is denied, or encryption setup fails
     */
    public async start(): Promise<void> {
        const currentState = this.state;

        if (currentState === RecorderState.Recording) {
            throw this.createError(ErrorCode.RecordingInProgress, 'Recording is already in progress');
        }

        if (currentState === RecorderState.Stopped) {
            throw this.createError(
                ErrorCode.RecorderStopped,
                'Recorder has been stopped. Create a new instance to record again.',
            );
        }

        if (currentState === RecorderState.Paused) {
            throw this.createError(ErrorCode.InvalidState, 'Recording is paused. Use resume() instead.');
        }

        try {
            const filePath = await this.nativeModule.start(this._sessionId);
            this._filePath = filePath;
            // State will be updated via event listener
        } catch (error) {
            const normalizedError = this.errorNormalizer.normalize(error);
            this.handleError(normalizedError);
            throw normalizedError;
        }
    }

    /**
     * Pauses the current recording. File remains open.
     * Call resume() to continue recording to the same file.
     *
     * @returns Promise that resolves to the absolute path of the encrypted file
     * @throws {SecureRecorderError} If no recording is active or pausing fails
     */
    public async pause(): Promise<RecordedAudio> {
        if (this.state !== RecorderState.Recording) {
            throw this.createError(ErrorCode.NoRecordingInProgress, 'No recording is currently in progress');
        }

        try {
            const recordedAudio = await this.nativeModule.pause();
            return recordedAudio;
        } catch (error) {
            const normalizedError = this.errorNormalizer.normalize(error);
            this.handleError(normalizedError);
            throw normalizedError;
        }
    }

    /**
     * Resumes a paused recording. Continues writing to the same file.
     *
     * @returns Promise that resolves to the absolute path of the encrypted file
     * @throws {SecureRecorderError} If recording is not paused or resuming fails
     */
    public async resume(): Promise<string> {
        if (this.state !== RecorderState.Paused) {
            throw this.createError(
                ErrorCode.InvalidState,
                'Recording is not paused. Use start() to begin a new recording.',
            );
        }

        try {
            const filePath = await this.nativeModule.resume();
            return filePath;
        } catch (error) {
            const normalizedError = this.errorNormalizer.normalize(error);
            this.handleError(normalizedError);
            throw normalizedError;
        }
    }

    /**
     * Stops the current recording session.
     *
     * @returns Promise that resolves to the absolute path of the encrypted file
     * @throws {SecureRecorderError} If no recording is active or stopping fails
     */
    /** Stops the recording and hands back the encrypted file plus the audio
     * duration it actually carries (measured by the native encryption stream). */
    public async stop(): Promise<RecordedAudio> {
        if (this.state !== RecorderState.Recording && this.state !== RecorderState.Paused) {
            throw this.createError(ErrorCode.NoRecordingInProgress, 'No recording is currently in progress');
        }

        try {
            const recordedAudio = await this.nativeModule.stop();
            // State will be updated via event listener
            return recordedAudio;
        } catch (error) {
            const normalizedError = this.errorNormalizer.normalize(error);
            this.handleError(normalizedError);
            throw normalizedError;
        }
    }

    /**
     * Cleans up resources and unsubscribes from events.
     * Call this when the recorder instance is no longer needed.
     */
    public dispose(): void {
        for (const subscription of this.subscriptions) {
            subscription.remove();
        }
        this.subscriptions.length = 0;
    }

    /**
     * Checks if microphone permission is granted.
     * Static utility method (like MediaDevices.getUserMedia).
     */
    public static async hasPermission(): Promise<boolean> {
        return await SecureRecorder.permissionManager.hasPermission();
    }

    /**
     * Requests microphone permission from the user.
     * Uses expo-audio internally to handle permission requests.
     * Static utility method (like MediaDevices.getUserMedia).
     *
     * @returns Promise that resolves to true if permission granted, false otherwise
     * @throws {SecureRecorderError} If permission request fails
     */
    public static async requestPermission(): Promise<boolean> {
        return await SecureRecorder.permissionManager.requestPermission();
    }

    /**
     * Opens a pull reader on an encrypted audio file: readNext() returns each
     * decrypted block in stream order until the reader is exhausted. The
     * reader id stays encapsulated inside the returned DecryptedStreamReader.
     *
     * @throws {SecureRecorderError} if the file does not exist
     */
    public static async openDecryptedStream(encryptedPath: string): Promise<DecryptedStreamReader> {
        return DecryptedStreamReader.open(SecureRecorderModule, encryptedPath);
    }

    /** Opens the live pcm stream of the running (or next) recording and
     * returns a pull reader over its plaintext lots: a consumer that never
     * catches up only misses its own copy, the encrypted recording stays
     * complete.
     *
     * DEV NOTE: the pipeline's live vad consumes this stream during captures. */
    public static async openLivePcmStream(): Promise<LivePcmStreamReader> {
        return LivePcmStreamReader.open(SecureRecorderModule);
    }

    /**
     * Encrypt a file using the same AES-256-GCM key and chunk format
     * used by the recording pipeline.
     *
     * Reads the input file in chunks and encrypts each chunk. The resulting
     * `.dat` file can be decrypted via {@link SecureRecorder.openDecryptedStream}.
     *
     * DEV ONLY: This exists to seed test data without requiring microphone
     * recording. The encrypted file uses the hardware-bound key stored by
     * SecureRecorder, so it is fully compatible with the production pipeline.
     *
     * @param inputPath Absolute path to the file to encrypt
     * @param outputPath Absolute path where the encrypted `.dat` file will be written
     * @param offsetBytes Leading input bytes to skip before encryption (e.g. a WAV RIFF header)
     * @returns Promise resolving to the output file path
     * @throws {SecureRecorderError} If the input file does not exist or encryption fails
     */
    public static async encryptFile(inputPath: string, outputPath: string, offsetBytes = 0): Promise<string> {
        return await SecureRecorderModule.encryptFile(inputPath, outputPath, offsetBytes);
    }

    /**
     * Encrypt a byte array using the same AES-256-GCM key and chunk format
     * used by the recording pipeline.
     *
     * The resulting `.dat` file can be decrypted via {@link SecureRecorder.openDecryptedStream}.
     *
     * DEV ONLY: Used after converting audio to the standard recording format
     * (16 kHz, mono, 16-bit PCM) so the encrypted output is indistinguishable
     * from a recorded file.
     *
     * @param data Raw bytes to encrypt
     * @param outputPath Absolute path where the encrypted `.dat` file will be written
     * @returns Promise resolving to the output file path
     * @throws {SecureRecorderError} If encryption fails
     */
    public static async encryptBytes(data: Uint8Array, outputPath: string): Promise<string> {
        return await SecureRecorderModule.encryptBytes(data, outputPath);
    }

    /**
     * Feeds the capture from a WAV replay instead of the microphone, until
     * uninstallSyntheticMicrophone runs. The native gate refuses a release app.
     *
     * DEV ONLY: the DevConsole e2e scenarios drive the real recording path with
     * it. Production code never calls it.
     *
     * @throws {SecureRecorderError} if the app is not debuggable or the file is not a capture-format wav
     */
    public static async installSyntheticMicrophone(wavPath: string, playbackSpeed: number): Promise<void> {
        return await SecureRecorderModule.installSyntheticMicrophone(wavPath, playbackSpeed);
    }

    /**
     * Restores the microphone after installSyntheticMicrophone. A silent no-op
     * where the installer is refused.
     *
     * DEV ONLY: see installSyntheticMicrophone.
     */
    public static async uninstallSyntheticMicrophone(): Promise<void> {
        return await SecureRecorderModule.uninstallSyntheticMicrophone();
    }

    /**
     * Suspends until the installed replay exhausts its file, so a capture stops
     * on the source's own end-of-replay signal: a JS timer never fires during
     * a long replay. The native gate refuses a release app.
     *
     * DEV ONLY: see installSyntheticMicrophone.
     *
     * @throws {SecureRecorderError} if the app is not debuggable or no synthetic microphone is installed
     */
    public static async waitForSyntheticExhaustion(): Promise<void> {
        return await SecureRecorderModule.waitForSyntheticExhaustion();
    }

    /** Measures the audio duration an encrypted recording actually carries, in
     * milliseconds, by walking its sealed frames without decrypting. */
    public static async measureRecordedAudio(encryptedPath: string): Promise<number> {
        return await SecureRecorderModule.measureRecordedAudio(encryptedPath);
    }

    /** Shreds an encrypted recording off the disk (zeroed before unlink); a
     * no-op when the file is already gone. */
    public static async destroy(encryptedPath: string): Promise<void> {
        return await SecureRecorderModule.destroy(encryptedPath);
    }

    /** Finds the `<prefix>*.dat` recorded files of the recording directory:
     * the boot sweep reads this list to shred the files no encounter references
     * anymore. */
    public static async getRecordedFiles(prefix: string): Promise<RecordedFile[]> {
        const filesByPath = await SecureRecorderModule.getRecordedFiles(prefix);

        return Object.entries(filesByPath).map(([path, sizeBytes]) => new RecordedFile(path, sizeBytes));
    }

    private async syncState(): Promise<void> {
        const status = await this.nativeModule.getStatus();
        this.updateStateFromStatus(status);
    }

    private updateStateFromStatus(status: RecordingStatus): void {
        const previousState = this._state;

        // Native code now returns state directly, no conversion needed
        this._state = status.state;
        this._filePath = status.filePath;

        // Fire status change event if state changed
        if (previousState !== this._state) {
            this.onstatuschange?.({
                state: this._state,
                sessionId: this._sessionId,
                filePath: this._filePath,
                reason: status.reason,
            });
        }
    }

    private handleError(error: SecureRecorderError): void {
        this.onerror?.(error);
    }

    private createError(code: ErrorCode, message: string, details?: unknown): SecureRecorderError {
        return this.errorNormalizer.createError(code, message, details);
    }
}
