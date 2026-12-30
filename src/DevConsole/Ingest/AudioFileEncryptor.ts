import * as Crypto from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import { SecureRecorder } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import { PcmSampleConverter } from '@/Math';
import { AudioIngestException } from '../Exception/AudioIngestException';
import { AudioEncryptionResult } from '../Value/AudioEncryptionResult';
import { FileStat } from '../Value/FileStat';
import { AudioFileReader } from './AudioFileReader';
import { WavHeader } from './WavHeader';
import { ErrorMessage } from '@/Exception';

/**
 * Encrypts a raw audio file (16 kHz mono s16le WAV or headerless PCM) into a .dat file identical to a recorded one.
 * Encryption runs natively from the PCM data offset, so large files never enter the JS heap.
 */
export class AudioFileEncryptor {
    /** Upper bound of a RIFF header (fmt + optional LIST chunks before data). */
    public static readonly WAV_HEADER_MAX_BYTES = 1024;
    private static readonly PCM_BYTES_PER_MS = AudioFormat.SAMPLES_PER_MS * PcmSampleConverter.BYTES_PER_SAMPLE;

    public constructor(
        private readonly fileReader: AudioFileReader,
        private readonly logger: AppLogger,
    ) {}

    /** Duration of 16 kHz mono s16le PCM bytes. */
    public static getDurationMsOfPcmBytes(nbBytes: number): number {
        return nbBytes / AudioFileEncryptor.PCM_BYTES_PER_MS;
    }

    /** SecureRecorder takes bare POSIX paths, not file:// URIs. */
    public static toNativePath(path: string): string {
        return path.replace(/^file:\/\//, '');
    }

    public async encrypt(sourcePath: string): Promise<AudioEncryptionResult> {
        const encryptedPath = this.createEncryptedPath();
        const source = new File(AudioFileReader.toFileUri(sourcePath));
        if (!source.exists) {
            throw new AudioIngestException(`Input file not found: ${sourcePath}`, 'INPUT_FILE_MISSING');
        }

        const sourceSizeBytes = source.size;
        const isWav = sourcePath.toLowerCase().endsWith('.wav');
        let durationMs: number;

        try {
            const pcmOffset = isWav ? await this.readWavPcmOffset(sourcePath) : 0;
            await SecureRecorder.encryptFile(AudioFileEncryptor.toNativePath(sourcePath), encryptedPath, pcmOffset);
            durationMs = AudioFileEncryptor.getDurationMsOfPcmBytes(sourceSizeBytes - pcmOffset);
        } catch (error: unknown) {
            if (error instanceof AudioIngestException) {
                throw error;
            }
            const message = ErrorMessage.describe(error);
            throw new AudioIngestException(
                `Encryption failed: ${message}`,
                'ENCRYPTION_FAILED',
                error instanceof Error ? error : undefined,
            );
        }

        const encrypted = new File(AudioFileReader.toFileUri(encryptedPath));
        const encryptedSizeBytes = encrypted.exists ? encrypted.size : 0;
        this.logger.debug('AudioFileEncryptor: encrypted file', { sourcePath, encryptedPath, isWav, durationMs });

        return new AudioEncryptionResult(
            new FileStat(sourcePath, sourceSizeBytes),
            new FileStat(encryptedPath, encryptedSizeBytes),
            durationMs,
        );
    }

    public async encryptAll(sourcePaths: readonly string[]): Promise<AudioEncryptionResult[]> {
        const results: AudioEncryptionResult[] = [];
        for (const sourcePath of sourcePaths) {
            results.push(await this.encrypt(sourcePath));
        }

        return results;
    }

    private createEncryptedPath(): string {
        const randomSuffix = Crypto.randomUUID().split('-')[0];

        return AudioFileEncryptor.toNativePath(`${Paths.document.uri}fixture_${randomSuffix}.dat`);
    }

    /** Reads only the RIFF header, checks the format is 16 kHz mono 16-bit PCM and returns where the samples start. */
    private async readWavPcmOffset(sourcePath: string): Promise<number> {
        const headerBytes = await this.fileReader.readRange(sourcePath, 0, AudioFileEncryptor.WAV_HEADER_MAX_BYTES);
        const header = WavHeader.fromBytes(headerBytes);
        const isRecordingFormat =
            header.isPcm() &&
            header.hasSupportedBitDepth() &&
            header.nbChannels === WavHeader.NB_CHANNELS_MONO &&
            header.sampleRateHz === AudioFormat.SAMPLE_RATE_HZ;
        if (!isRecordingFormat) {
            throw new AudioIngestException(
                `Unsupported WAV format: ${header.sampleRateHz} Hz, ${header.nbChannels} channel(s), ` +
                    `${header.bitsPerSample}-bit. Resample to 16 kHz mono 16-bit PCM first.`,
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
