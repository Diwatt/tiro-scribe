import { File, Paths } from 'expo-file-system';
import { SecureRecorder } from 'secure-recorder';
import { Container } from '@/Core/Container';
import { ScenarioException } from './Exception/ScenarioException';
import { WavReader } from './WavReader';
import { EncryptedAudio } from './Value/EncryptedAudio';
import { WavHeader } from './Value/WavHeader';

/**
 * AudioEncryptor - seals a pack WAV into the same encrypted .dat the
 * recorder writes (independent AES-256-GCM chunks), starting at the PCM
 * offset so the samples never enter the JS heap. The output name carries the
 * encounter session id, so an interrupted run leaves an `encounter-*.dat`
 * the boot sweep recognises and shreds.
 */
export class AudioEncryptor {
    public constructor(private readonly wavReader: WavReader) {}

    /** SecureRecorder takes bare POSIX paths, not file:// URIs. */
    private static toNativePath(path: string): string {
        return path.replace(/^file:\/\//, '');
    }

    public async encrypt(sourcePath: string, sessionId: string): Promise<EncryptedAudio> {
        const header = await this.wavReader.readHeader(sourcePath);
        const encryptedPath = AudioEncryptor.toNativePath(`${Paths.document.uri}${sessionId}.dat`);
        try {
            await SecureRecorder.encryptFile(
                AudioEncryptor.toNativePath(sourcePath),
                encryptedPath,
                header.dataOffset,
            );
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
}

Container.register(
    AudioEncryptor,
    () => new AudioEncryptor(Container.get(WavReader)),
);
