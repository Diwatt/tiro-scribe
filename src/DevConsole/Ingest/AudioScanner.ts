import { Directory, File, Paths } from 'expo-file-system';
import { Container } from '@/Core/Container';
import { ScannedAudioFile } from '../Value/ScannedAudioFile';
import { AudioFileReader } from './AudioFileReader';

/** Lists the raw audio files of a directory and finds their encrypted copy (`<name>.dat` in Documents). */
export class AudioScanner {
    private static readonly AUDIO_EXTENSIONS: readonly string[] = ['.pcm', '.wav', '.aiff', '.aif', '.raw'];

    /** Returns an empty list when the directory does not exist. */
    public async scan(directory: string): Promise<ScannedAudioFile[]> {
        const folder = new Directory(AudioFileReader.toFileUri(directory));
        if (!folder.exists) {
            return [];
        }

        return folder
            .list()
            .filter((entry) => AudioScanner.hasAudioExtension(entry.name))
            .map((entry) => {
                const sourcePath = `${directory}/${entry.name}`;
                const encryptedPath = `${Paths.document.uri}${entry.name}.dat`;

                return new ScannedAudioFile(
                    entry.name,
                    sourcePath,
                    new File(AudioFileReader.toFileUri(sourcePath)).size,
                    new File(encryptedPath).exists ? encryptedPath : null,
                    null,
                );
            });
    }

    private static hasAudioExtension(fileName: string): boolean {
        const lowerName = fileName.toLowerCase();

        return AudioScanner.AUDIO_EXTENSIONS.some((extension) => lowerName.endsWith(extension));
    }
}

Container.register(AudioScanner, () => new AudioScanner());
