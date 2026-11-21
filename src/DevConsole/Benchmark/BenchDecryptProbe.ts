import { File, Paths } from 'expo-file-system';
import { SecureRecorder } from 'secure-recorder';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import { PcmSampleConverter } from '@/Math';

/**
 * Result of one decrypt probe: the audio the probe encrypted and re-read, the
 * encryption wall time, and the decryption wall time (disk read + AES-GCM,
 * the exact cost the background pass pays per byte of audio). Timings only -
 * never part of the RTF.
 */
export class BenchDecryptProbeResult {
    public constructor(
        public readonly audioMs: number,
        public readonly encryptMs: number,
        public readonly decryptMs: number,
        public readonly bytes: number,
    ) {}
}

/**
 * BenchDecryptProbe - measures what the sequential decrypted reader costs on
 * the exact audio of a bench run: the window waveforms are concatenated in
 * window order, encrypted to a throwaway .dat with the production
 * SecureRecorder path (hardware key, chunked AES-256-GCM), then read back
 * through openDecryptedStream while timing the read. The .dat lives in the
 * cache directory and is deleted after the measurement.
 */
export class BenchDecryptProbe {
    private static readonly PROBE_FILE_NAME = 'bench_decrypt_probe.dat';

    public static async run(
        windowNumbers: readonly number[],
        waveforms: ReadonlyMap<number, Float32Array>,
    ): Promise<BenchDecryptProbeResult> {
        const converter = Container.get(PcmSampleConverter);
        const missing = windowNumbers.find((window) => waveforms.get(window) == null);
        if (missing != null) {
            throw new Error(`Decrypt probe missing waveform for window ${missing}`);
        }

        const nbSamples = windowNumbers.reduce((total, window) => total + waveforms.get(window)!.length, 0);
        const concatenated = new Float32Array(nbSamples);
        let offset = 0;
        for (const window of windowNumbers) {
            const waveform = waveforms.get(window)!;
            concatenated.set(waveform, offset);
            offset += waveform.length;
        }

        const pcm16 = converter.float32ToInt16(concatenated);
        const bytes = new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength);
        const probePath = `${Paths.cache.uri.replace('file://', '')}${BenchDecryptProbe.PROBE_FILE_NAME}`;

        const encryptStartedAtMs = Date.now();
        await SecureRecorder.encryptBytes(bytes, probePath);
        const encryptMs = Date.now() - encryptStartedAtMs;

        const decryptStartedAtMs = Date.now();
        const reader = await SecureRecorder.openDecryptedStream(probePath);
        try {
            let isLast = false;
            while (!isLast) {
                const chunk = await reader.readNext();
                isLast = chunk.isLast;
            }
        } finally {
            await reader.close();
        }
        const decryptMs = Date.now() - decryptStartedAtMs;

        await BenchDecryptProbe.deleteProbeFile();

        return new BenchDecryptProbeResult(AudioFormat.getDurationMsOf(nbSamples), encryptMs, decryptMs, bytes.length);
    }

    /** Best-effort cleanup: the probe file lives in the cache directory, so a
     * failed delete is logged and never masks the measurement. */
    private static async deleteProbeFile(): Promise<void> {
        try {
            await new File(`file://${Paths.cache.uri}${BenchDecryptProbe.PROBE_FILE_NAME}`).delete();
        } catch {
            // Cache cleanup is best effort.
        }
    }
}
