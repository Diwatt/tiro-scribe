import { File, Paths } from 'expo-file-system';
import { SecureRecorder } from 'secure-recorder';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import { PcmSampleConverter } from '@/Math';
import { EncryptionRoundTripTiming } from '../Value/EncryptionRoundTripTiming';

/**
 * Times the production encryption path on benchmark audio: encrypts the concatenated waveforms to a throwaway .dat
 * in the cache directory (hardware key, chunked AES-256-GCM), then reads it back through openDecryptedStream.
 */
export class EncryptionRoundTripTimer {
    private static readonly TEMPORARY_FILE_NAME = 'encryption_round_trip.dat';

    public constructor(private readonly sampleConverter: PcmSampleConverter) {}

    public async measure(waveforms: readonly Float32Array[]): Promise<EncryptionRoundTripTiming> {
        const pcm16 = this.sampleConverter.float32ToInt16(EncryptionRoundTripTimer.concatenate(waveforms));
        const bytes = new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength);
        const filePath = `${Paths.cache.uri.replace('file://', '')}${EncryptionRoundTripTimer.TEMPORARY_FILE_NAME}`;

        const encryptStartedAtMs = Date.now();
        await SecureRecorder.encryptBytes(bytes, filePath);
        const encryptMs = Date.now() - encryptStartedAtMs;

        const decryptStartedAtMs = Date.now();
        await EncryptionRoundTripTimer.readToEnd(filePath);
        const decryptMs = Date.now() - decryptStartedAtMs;

        await EncryptionRoundTripTimer.deleteTemporaryFile(filePath);

        return new EncryptionRoundTripTiming(AudioFormat.getDurationMsOf(pcm16.length), encryptMs, decryptMs, bytes.length);
    }

    private static concatenate(waveforms: readonly Float32Array[]): Float32Array {
        const nbSamples = waveforms.reduce((total, waveform) => total + waveform.length, 0);
        const concatenated = new Float32Array(nbSamples);
        let offset = 0;
        for (const waveform of waveforms) {
            concatenated.set(waveform, offset);
            offset += waveform.length;
        }

        return concatenated;
    }

    private static async readToEnd(filePath: string): Promise<void> {
        const stream = await SecureRecorder.openDecryptedStream(filePath);
        try {
            let isLast = false;
            while (!isLast) {
                isLast = (await stream.readNext()).isLast;
            }
        } finally {
            await stream.close();
        }
    }

    /** Cache cleanup is best effort: a failed delete never hides the measurement. */
    private static async deleteTemporaryFile(filePath: string): Promise<void> {
        try {
            await new File(`file://${filePath}`).delete();
        } catch {
            // The OS purges the cache directory anyway.
        }
    }
}

Container.register(EncryptionRoundTripTimer, () => new EncryptionRoundTripTimer(Container.get(PcmSampleConverter)));
