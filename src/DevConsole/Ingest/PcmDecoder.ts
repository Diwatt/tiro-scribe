import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import { PcmSampleConverter } from '@/Math';
import { ScenarioException } from '@/Scenario/Exception/ScenarioException';
import { WavHeader } from '@/Scenario/Value/WavHeader';
import { AudioIngestException } from '../Exception/AudioIngestException';
import { AudioResampler } from './AudioResampler';

/**
 * Decodes WAV or headerless s16le PCM bytes to 16 kHz mono float samples in [-1, 1]. Stereo WAVs are downmixed,
 * other sample rates resampled.
 */
export class PcmDecoder {
    public static readonly TARGET_SAMPLE_RATE_HZ = AudioFormat.SAMPLE_RATE_HZ;
    private static readonly RAW_PCM_EXTENSIONS: readonly string[] = ['.pcm', '.raw'];

    public constructor(
        private readonly logger: AppLogger,
        private readonly sampleConverter: PcmSampleConverter,
    ) {}

    /** @throws {AudioIngestException} When the bytes are neither a supported WAV nor a .pcm/.raw file. */
    public decode(bytes: Uint8Array, path: string): Float32Array {
        if (PcmDecoder.hasWavSignature(bytes)) {
            return this.decodeWav(bytes);
        }

        if (PcmDecoder.hasRawPcmExtension(path)) {
            return this.sampleConverter.int16ToFloat32(PcmDecoder.viewAsInt16(bytes));
        }

        throw new AudioIngestException(
            `Unsupported audio format: ${path}. Only WAV and raw PCM (.pcm, .raw) are supported.`,
            'UNSUPPORTED_AUDIO_FORMAT',
        );
    }

    private decodeWav(bytes: Uint8Array): Float32Array {
        let header: WavHeader;
        try {
            header = WavHeader.fromBytes(bytes);
        } catch (error: unknown) {
            if (error instanceof ScenarioException) {
                throw new AudioIngestException(error.message, error.code, error);
            }
            throw error;
        }

        if (!header.isPcm()) {
            throw new AudioIngestException(
                `Unsupported WAV format: ${header.audioFormat} (only PCM format 1 is supported)`,
                'UNSUPPORTED_WAV_FORMAT',
            );
        }

        if (!header.hasSupportedBitDepth()) {
            throw new AudioIngestException(
                `Unsupported bit depth: ${header.bitsPerSample} (only 16-bit is supported)`,
                'UNSUPPORTED_BIT_DEPTH',
            );
        }

        if (!header.isMonoOrStereo()) {
            throw new AudioIngestException(
                `Unsupported channel count: ${header.nbChannels} (only mono or stereo is supported)`,
                'UNSUPPORTED_CHANNEL_COUNT',
            );
        }

        const samples = PcmDecoder.viewAsInt16(
            bytes.subarray(header.dataOffset, header.dataOffset + header.dataSizeBytes),
        );
        const mono =
            header.nbChannels === WavHeader.NB_CHANNELS_MONO
                ? this.sampleConverter.int16ToFloat32(samples)
                : this.sampleConverter.stereoToMono(samples);

        if (header.sampleRateHz === PcmDecoder.TARGET_SAMPLE_RATE_HZ) {
            return mono;
        }
        this.logger.info('PcmDecoder: resampling WAV', {
            fromRateHz: header.sampleRateHz,
            toRateHz: PcmDecoder.TARGET_SAMPLE_RATE_HZ,
        });

        return AudioResampler.resample(mono, header.sampleRateHz, PcmDecoder.TARGET_SAMPLE_RATE_HZ);
    }

    /** "RIFF" at bytes 0-3 and "WAVE" at bytes 8-11. */
    private static hasWavSignature(bytes: Uint8Array): boolean {
        const ascii = (start: number): string =>
            String.fromCharCode(bytes[start], bytes[start + 1], bytes[start + 2], bytes[start + 3]);

        return bytes.length >= 12 && ascii(0) === 'RIFF' && ascii(8) === 'WAVE';
    }

    private static hasRawPcmExtension(path: string): boolean {
        const lowerPath = path.toLowerCase();

        return PcmDecoder.RAW_PCM_EXTENSIONS.some((extension) => lowerPath.endsWith(extension));
    }

    private static viewAsInt16(bytes: Uint8Array): Int16Array {
        return new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / PcmSampleConverter.BYTES_PER_SAMPLE);
    }
}

Container.register(PcmDecoder, () => new PcmDecoder(Container.get(AppLogger), Container.get(PcmSampleConverter)));
