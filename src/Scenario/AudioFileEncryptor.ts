import * as Crypto from 'expo-crypto';
import { File, FileMode, Paths } from 'expo-file-system';
import { SecureRecorder } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { ScenarioException } from './Exception/ScenarioException';
import { AudioEncryptionResult } from './Value/AudioEncryptionResult';
import { EncryptedAudio } from './Value/EncryptedAudio';
import { FileStat } from './Value/FileStat';
import { WavHeader } from './Value/WavHeader';
import { WavReader } from './WavReader';

/**
 * AudioFileEncryptor - seals raw audio (16 kHz mono s16le WAV or headerless PCM)
 * into a .dat file identical to a recorded one: independent AES-256-GCM chunks
 * written natively from the PCM offset, so large files never enter the JS heap.
 */
export class AudioFileEncryptor {
    /** Upper bound of a RIFF header (fmt + optional LIST chunks before data). */
    public static readonly WAV_HEADER_MAX_BYTES = 1024;
    private static readonly PCM_BYTES_PER_MS = AudioFormat.SAMPLES_PER_MS * WavHeader.BYTES_PER_SAMPLE;

    public constructor(
        private readonly wavReader: WavReader,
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

    /** Encrypts one fixture file to a .dat named after a random suffix. */
    public async encrypt(sourcePath: string): Promise<AudioEncryptionResult> {
        const encryptedPath = this.createFixtureEncryptedPath();
        const source = new File(WavReader.toFileUri(sourcePath));
        if (!source.exists) {
            throw new ScenarioException(`Input file not found: ${sourcePath}`, 'INPUT_FILE_MISSING');
        }

        const sourceSizeBytes = source.size;
        const isWav = sourcePath.toLowerCase().endsWith('.wav');
        let durationMs: number;

        try {
            const pcmOffset = isWav ? await this.readWavPcmOffset(sourcePath) : 0;
            await this.seal(sourcePath, encryptedPath, pcmOffset);
            durationMs = AudioFileEncryptor.getDurationMsOfPcmBytes(sourceSizeBytes - pcmOffset);
        } catch (error: unknown) {
            if (error instanceof ScenarioException) {
                throw error;
            }
            const message = ErrorMessage.describe(error);
            throw new ScenarioException(
                `Encryption failed: ${message}`,
                'ENCRYPTION_FAILED',
                error instanceof Error ? error : undefined,
            );
        }

        const encrypted = new File(WavReader.toFileUri(encryptedPath));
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

    /** Seals one pack WAV into the session's .dat: the output name carries the encounter session id. */
    public async encryptForSession(sourcePath: string, sessionId: string): Promise<EncryptedAudio> {
        const header = await this.wavReader.readHeader(sourcePath);
        const encryptedPath = AudioFileEncryptor.toNativePath(`${Paths.document.uri}${sessionId}.dat`);
        try {
            await this.seal(sourcePath, encryptedPath, header.dataOffset);
        } catch (error: unknown) {
            throw new ScenarioException(
                `Encryption failed for ${sourcePath}`,
                'ENCRYPTION_FAILED',
                error instanceof Error ? error : undefined,
            );
        }
        const source = new File(WavReader.toFileUri(sourcePath));
        const nbPcmBytes = Math.max(0, source.size - header.dataOffset);

        return new EncryptedAudio(encryptedPath, WavHeader.getDurationMsOfPcmBytes(nbPcmBytes));
    }

    private createFixtureEncryptedPath(): string {
        const randomSuffix = Crypto.randomUUID().split('-')[0];

        return AudioFileEncryptor.toNativePath(`${Paths.document.uri}fixture_${randomSuffix}.dat`);
    }

    private async readHeaderBytes(sourcePath: string): Promise<Uint8Array> {
        const handle = new File(WavReader.toFileUri(sourcePath)).open(FileMode.ReadOnly);
        try {
            handle.offset = 0;

            return await handle.readBytes(AudioFileEncryptor.WAV_HEADER_MAX_BYTES);
        } finally {
            handle.close();
        }
    }

    /** Reads only the RIFF header, checks the format is 16 kHz mono 16-bit PCM and returns where the samples start. */
    private async readWavPcmOffset(sourcePath: string): Promise<number> {
        const header = WavHeader.fromBytes(await this.readHeaderBytes(sourcePath));
        const isRecordingFormat =
            header.isPcm() &&
            header.hasSupportedBitDepth() &&
            header.nbChannels === WavHeader.NB_CHANNELS_MONO &&
            header.sampleRateHz === AudioFormat.SAMPLE_RATE_HZ;
        if (!isRecordingFormat) {
            throw new ScenarioException(
                `Unsupported WAV format: ${header.sampleRateHz} Hz, ${header.nbChannels} channel(s), ` +
                    `${header.bitsPerSample}-bit. Resample to 16 kHz mono 16-bit PCM first.`,
                'UNSUPPORTED_WAV_FORMAT',
            );
        }

        return header.dataOffset;
    }

    private async seal(sourcePath: string, encryptedPath: string, pcmOffset: number): Promise<void> {
        await SecureRecorder.encryptFile(AudioFileEncryptor.toNativePath(sourcePath), encryptedPath, pcmOffset);
    }
}

Container.register(
    AudioFileEncryptor,
    () => new AudioFileEncryptor(Container.get(WavReader), Container.get(AppLogger)),
);
