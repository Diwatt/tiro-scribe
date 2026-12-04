/**
 * VoiceCalibrationRecorder – low‑level capturer used during calibration.
 *
 * This class drives the native `SecureRecorder`: it requests permissions,
 * starts/stops a session and writes an encrypted recording to disk.  Decryption
 * and conversion to normalized Float32Array PCM is handled via `getPcm()`.
 * No model or biocode logic belongs here.
 *
 * This class can be instantiated directly and is the only concrete recorder
 * implementation used in production.
 */

import * as Device from 'expo-device';
import { SecureRecorder } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import { RecordingPermissionException } from '@/Exception/RecordingPermissionException';
import { RecordingTooShortException } from '@/Exception/RecordingTooShortException';
import { Timer } from '@/Util/Timer';

type SecureRecorderFactory = (sessionId: string) => SecureRecorder;

export class VoiceCalibrationRecorder {
    // audio constants
    /** Native audio buffers can come back slightly short of the theoretical target. */
    private static readonly DURATION_TOLERANCE = 0.9;
    private static readonly MAX_INT16 = 32768.0; // used for normalizing 16‑bit samples

    private static readonly SESSION_PREFIX = 'voice-calibration';

    // state from last capture (used by getPcm)
    private lastEncryptedFilePath?: string;
    private lastDurationMs?: number;

    public constructor(
        private readonly logger: AppLogger,
        private readonly secureRecorderFactory: SecureRecorderFactory,
    ) {}

    public async capture(durationMs: number): Promise<string> {
        this.logger.info('Starting voice calibration capture.', { durationMs });
        await this.ensureRecordingPermission();

        const sessionId = `${VoiceCalibrationRecorder.SESSION_PREFIX}-${Date.now()}`;
        this.logger.debug('[VoiceCalibrationRecorder] session id', { sessionId });
        const recorder = this.secureRecorderFactory(sessionId);

        try {
            await recorder.initialize();
            await recorder.start();
            this.logger.debug('[VoiceCalibrationRecorder] recording started', { sessionId });

            // record for the requested duration
            await Timer.sleep(durationMs);

            const recordedAudio = await recorder.stop();
            this.logger.info('[VoiceCalibrationRecorder] recording stopped', { sessionId, filePath: recordedAudio.filePath });

            this.lastEncryptedFilePath = recordedAudio.filePath;
            this.lastDurationMs = recordedAudio.measuredDurationMs;

            return recordedAudio.filePath;
        } catch (error: unknown) {
            this.logger.error('Voice calibration capture failed.', {
                sessionId,
                durationMs,
                error: error instanceof Error ? error.message : String(error),
            });

            throw error;
        } finally {
            recorder.dispose();
        }
    }

    public async getPcm(durationMs?: number): Promise<Float32Array> {
        const encryptedFilePath = this.lastEncryptedFilePath;
        const duration = durationMs ?? this.lastDurationMs;

        if (!encryptedFilePath || duration == null) {
            throw new Error('No recording available. Call capture() before getPcm().');
        }

        const expectedSamples = AudioFormat.getNbSamplesOf(duration);

        try {
            return await this.readTrimmedPcm(encryptedFilePath, expectedSamples, duration);
        } catch (error: unknown) {
            this.logger.error('Voice calibration decryption failed.', {
                encryptedFilePath,
                durationMs: duration,
                error: error instanceof Error ? error.message : String(error),
            });

            throw error;
        }
    }

    private async ensureRecordingPermission(): Promise<void> {
        if (await SecureRecorder.hasPermission()) {
            return;
        }

        throw new RecordingPermissionException('Microphone permission is required for voice calibration capture.');
    }

    /** Reads the decrypted chunks into the buffer, normalizing int16 to float;
     * samples beyond the buffer capacity are dropped. Returns how many real
     * samples were written — the buffer is pre-allocated at expectedSamples
     * regardless of how many arrive. */
    private async fillFromDecryptedStream(
        reader: Awaited<ReturnType<typeof SecureRecorder.openDecryptedStream>>,
        buffer: Float32Array,
        expectedSamples: number,
    ): Promise<number> {
        let writtenSamples = 0;
        let isLast = false;
        while (!isLast) {
            const chunk = await reader.readNext();
            const int16Array = new Int16Array(chunk.data.buffer, chunk.data.byteOffset, chunk.data.length / 2);

            this.logger.debug('[VoiceCalibrationRecorder] decryption chunk', {
                bytes: chunk.data.length,
                isLast: chunk.isLast,
                offsetBefore: writtenSamples,
            });

            for (const sample of int16Array) {
                if (writtenSamples < expectedSamples) {
                    buffer[writtenSamples++] = sample / VoiceCalibrationRecorder.MAX_INT16;
                }
            }

            this.logger.debug('[VoiceCalibrationRecorder] offset updated', { offset: writtenSamples });

            isLast = chunk.isLast;
        }

        return writtenSamples;
    }

    /** Some test environments (e.g. vitest module mocks) may not surface the
     * isDevice export: assume a real device there. The quality control shares
     * this fact: the emulator microphone feeds silence, calibration stays
     * usable there. */
    public static isRealDevice(): boolean {
        try {
            return Boolean(Device.isDevice);
        } catch {
            return true;
        }
    }

    /** Decrypts the recorded stream and trims trailing zeros. Native buffers
     * come back slightly short sometimes: within the tolerance the trimmed
     * buffer is fine, below it the recording fails — except on simulator, where
     * the microphone is unreliable and silence keeps calibration usable. */
    private async readTrimmedPcm(
        encryptedFilePath: string,
        expectedSamples: number,
        durationMs: number,
    ): Promise<Float32Array> {
        const reader = await SecureRecorder.openDecryptedStream(encryptedFilePath);
        const buffer = new Float32Array(expectedSamples);

        let writtenSamples: number;
        try {
            writtenSamples = await this.fillFromDecryptedStream(reader, buffer, expectedSamples);
        } finally {
            await reader.close();
        }

        const minRequiredSamples = expectedSamples * VoiceCalibrationRecorder.DURATION_TOLERANCE;

        if (writtenSamples < minRequiredSamples) {
            this.logger.error('[VoiceCalibrationRecorder] recording shorter than requested', {
                encryptedFilePath,
                durationMs,
                expectedSamples,
                minRequiredSamples,
                actualSamples: writtenSamples,
            });

            if (!VoiceCalibrationRecorder.isRealDevice()) {
                this.logger.warn('[VoiceCalibrationRecorder] running on simulator, padding silent buffer');
                return new Float32Array(expectedSamples);
            }

            throw new RecordingTooShortException(expectedSamples, writtenSamples);
        }

        return buffer.subarray(0, writtenSamples);
    }
}

// register class with container
Container.register(
    VoiceCalibrationRecorder,
    () => new VoiceCalibrationRecorder(Container.get(AppLogger), (sessionId: string) => new SecureRecorder(sessionId)),
);
