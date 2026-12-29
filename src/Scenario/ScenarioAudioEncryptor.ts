import { File, Paths } from 'expo-file-system';
import { SecureRecorder } from 'secure-recorder';
import { Container } from '@/Core/Container';
import { ScenarioException } from './Exception/ScenarioException';
import { ScenarioWavReader } from './ScenarioWavReader';
import { ScenarioEncryptedAudio } from './Value/ScenarioEncryptedAudio';
import { ScenarioWavHeader } from './Value/ScenarioWavHeader';

/**
 * ScenarioAudioEncryptor - seals a pack WAV into the same encrypted .dat the
 * recorder writes (independent AES-256-GCM chunks), starting at the PCM
 * offset so the samples never enter the JS heap. The output name carries the
 * encounter session id, so an interrupted run leaves an `encounter-*.dat`
 * the boot sweep recognises and shreds.
 */
export class ScenarioAudioEncryptor {
    public constructor(private readonly wavReader: ScenarioWavReader) {}

    /** SecureRecorder takes bare POSIX paths, not file:// URIs. */
    private static toNativePath(path: string): string {
        return path.replace(/^file:\/\//, '');
    }

    public async encrypt(sourcePath: string, sessionId: string): Promise<ScenarioEncryptedAudio> {
        const header = await this.wavReader.readHeader(sourcePath);
        const encryptedPath = ScenarioAudioEncryptor.toNativePath(`${Paths.document.uri}${sessionId}.dat`);
        try {
            await SecureRecorder.encryptFile(
                ScenarioAudioEncryptor.toNativePath(sourcePath),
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
        const source = new File(ScenarioWavReader.toFileUri(sourcePath));
        const nbPcmBytes = Math.max(0, source.size - header.dataOffset);

        return new ScenarioEncryptedAudio(encryptedPath, ScenarioWavHeader.getDurationMsOfPcmBytes(nbPcmBytes));
    }
}

Container.register(
    ScenarioAudioEncryptor,
    () => new ScenarioAudioEncryptor(Container.get(ScenarioWavReader)),
);
