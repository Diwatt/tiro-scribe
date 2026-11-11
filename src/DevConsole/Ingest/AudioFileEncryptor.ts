import * as Crypto from 'expo-crypto';
import { documentDirectory, getInfoAsync } from 'expo-file-system/legacy';
import { SecureRecorder } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { AudioIngest } from '../Data/AudioIngest';
import { SourceFile } from '../Data/SourceFile';
import { AudioFileReader } from './AudioFileReader';
import { AudioSegmentExtractor } from './AudioSegmentExtractor';
import { SourceIngestException } from './SourceIngestException';
import { WavHeader } from './WavHeader';
import { PcmSampleConverter } from '@/Math';

/**
 * AudioFileEncryptor – Encrypts raw audio files into the app's native format.
 *
 * WAV files are encrypted natively from their PCM data chunk (the RIFF header
 * is skipped through the native offset parameter), so multi-hundred-MB files
 * never enter the JS heap; only canonical mono 16 kHz 16-bit PCM WAVs are
 * accepted. Raw PCM files are encrypted directly. The resulting .dat file is
 * indistinguishable from a recorded file.
 *
 * Uses SecureRecorder.encryptFile under the hood.
 *
 * DEV ONLY. Not for production use.
 */
export class AudioFileEncryptor {
    /** Raw PCM sources are assumed s16le mono 16 kHz (scanner convention): 16 000 samples/s × 2 bytes. */
    private static readonly PCM_BYTES_PER_MS =
        AudioSegmentExtractor.SAMPLES_PER_MS * PcmSampleConverter.BYTES_PER_SAMPLE;
    public static readonly WAV_SAMPLE_RATE_HZ = 16000;
    /** RIFF headers (fmt + optional LIST chunks before data) stay far below this bound. */
    public static readonly WAV_HEADER_READ_BYTES = 1024;

    public constructor(
        private readonly fileReader: AudioFileReader,
        private readonly logger: AppLogger,
    ) {}

    public static durationFromSamples(sampleCount: number): number {
        return sampleCount / AudioSegmentExtractor.SAMPLES_PER_MS;
    }

    public static durationFromMono16kPcmBytes(byteCount: number): number {
        return byteCount / AudioFileEncryptor.PCM_BYTES_PER_MS;
    }

    /** The native SecureRecorder expects bare POSIX paths, not file:// URIs. */
    public static toNativePath(path: string): string {
        return path.replace(/^file:\/\//, '');
    }

    public async encrypt(inputPath: string): Promise<AudioIngest> {
        const outputPath = this.buildOutputPath();
        const inputInfo = await getInfoAsync(AudioFileReader.toFileUri(inputPath));
        if (!inputInfo.exists) {
            throw new SourceIngestException(`Input file not found: ${inputPath}`, 'INPUT_FILE_MISSING');
        }

        const inputSizeBytes = inputInfo.size ?? 0;
        const isWav = inputPath.toLowerCase().endsWith('.wav');
        let durationMs: number;

        try {
            if (isWav) {
                const dataOffset = await this.readWavDataOffset(inputPath);
                await SecureRecorder.encryptFile(AudioFileEncryptor.toNativePath(inputPath), outputPath, dataOffset);
                durationMs = AudioFileEncryptor.durationFromMono16kPcmBytes(inputSizeBytes - dataOffset);
            } else {
                await SecureRecorder.encryptFile(AudioFileEncryptor.toNativePath(inputPath), outputPath, 0);
                durationMs = AudioFileEncryptor.durationFromMono16kPcmBytes(inputSizeBytes);
            }
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            throw new SourceIngestException(
                `Encryption failed: ${message}`,
                'ENCRYPTION_FAILED',
                error instanceof Error ? error : undefined,
            );
        }

        const outputInfo = await getInfoAsync(AudioFileReader.toFileUri(outputPath));
        const outputSizeBytes = outputInfo.exists ? (outputInfo.size ?? 0) : 0;

        const inputFile = new SourceFile(inputPath, inputSizeBytes);
        const outputFile = new SourceFile(outputPath, outputSizeBytes);

        this.logger.debug('AudioFileEncryptor: encrypted file', {
            inputPath,
            outputPath,
            isWav,
            durationMs,
        });

        return new AudioIngest(inputFile, outputFile, durationMs);
    }

    public async encryptAll(paths: string[]): Promise<AudioIngest[]> {
        const results: AudioIngest[] = [];

        for (const path of paths) {
            const result = await this.encrypt(path);
            results.push(result);
        }

        return results;
    }

    private buildOutputPath(): string {
        const randomSuffix = Crypto.randomUUID().split('-')[0];
        const fixtureId = `fixture_${randomSuffix}`;
        const docDir = documentDirectory ?? '';

        return AudioFileEncryptor.toNativePath(`${docDir}${fixtureId}.dat`);
    }

    /** Reads only the RIFF header and returns the PCM data offset, after validating the canonical recording format. */
    private async readWavDataOffset(inputPath: string): Promise<number> {
        const headerBytes = await this.fileReader.readRange(inputPath, 0, AudioFileEncryptor.WAV_HEADER_READ_BYTES);
        const header = WavHeader.fromBytes(headerBytes);
        const isCanonical =
            header.isPcm &&
            header.isSupportedBitDepth &&
            header.channels === WavHeader.MONO_CHANNELS &&
            header.sampleRate === AudioFileEncryptor.WAV_SAMPLE_RATE_HZ;
        if (!isCanonical) {
            throw new SourceIngestException(
                `Unsupported WAV format: ${header.sampleRate} Hz, ${header.channels} channel(s), ${header.bitsPerSample}-bit. Resample to 16 kHz mono 16-bit PCM first.`,
                'UNSUPPORTED_WAV_FORMAT',
            );
        }

        return header.dataOffset;
    }
}

Container.register(
    AudioFileEncryptor,
    () => new AudioFileEncryptor(Container.get(AudioFileReader), Container.get(AppLogger)),
);
