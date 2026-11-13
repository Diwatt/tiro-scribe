import { Directory, File, Paths } from 'expo-file-system';
import { Container } from '@/Core/Container';
import { AudioFileEntry } from '../Data/AudioFileEntry';
import { AudioFileReader } from './AudioFileReader';

/**
 * AudioScanner – Discovers raw audio files in a directory and builds
 * enriched entries with encryption status.
 *
 * DEV ONLY. Not for production use.
 */
export class AudioScanner {
    private static readonly AUDIO_EXTENSIONS = new Set(['.pcm', '.wav', '.aiff', '.aif', '.raw']);

    public async scan(directory: string): Promise<AudioFileEntry[]> {
        const folder = new Directory(AudioFileReader.toFileUri(directory));
        if (!folder.exists) {
            return [];
        }

        const documentsDirectory = Paths.document.uri;

        return folder.list()
            .filter((entry) => AudioScanner.isAudioFile(entry.name))
            .map((entry) => {
                const name = entry.name;
                const sourcePath = `${directory}/${name}`;
                const encryptedName = `${name}.dat`;
                const encryptedPath = `${documentsDirectory}${encryptedName}`;
                const encrypted = new File(encryptedPath);

                return AudioFileEntry.create(
                    name,
                    sourcePath,
                    new File(AudioFileReader.toFileUri(sourcePath)).size,
                    encrypted.exists ? encryptedPath : null,
                    encrypted.exists,
                    null,
                );
            });
    }

    private static isAudioFile(name: string): boolean {
        const nameLower = name.toLowerCase();

        return Array.from(AudioScanner.AUDIO_EXTENSIONS).some((extension) => nameLower.endsWith(extension));
    }
}

Container.register(AudioScanner, () => new AudioScanner());
