import { File, FileMode } from 'expo-file-system';
import { Container } from '@/Core/Container';

/**
 * AudioFileReader – Reads a raw audio file from disk as bytes.
 * Single responsibility: file system access only, no audio interpretation.
 *
 * DEV ONLY. Not for production use.
 */
export class AudioFileReader {
    private static readonly FILE_SCHEME = 'file://';

    /** expo-file-system APIs require a file:// URI; the console forms accept bare POSIX paths. */
    public static toFileUri(path: string): string {
        return path.startsWith(AudioFileReader.FILE_SCHEME) ? path : `${AudioFileReader.FILE_SCHEME}${path}`;
    }

    public async readBytes(path: string): Promise<Uint8Array> {
        return AudioFileReader.file(path).bytes();
    }

    /** Reads a bounded byte range (position + length) so large files never enter the JS heap whole. */
    public async readRange(path: string, position: number, length: number): Promise<Uint8Array> {
        const handle = AudioFileReader.file(path).open(FileMode.ReadOnly);
        try {
            handle.offset = position;

            return await handle.readBytes(length);
        } finally {
            handle.close();
        }
    }

    public async readText(path: string): Promise<string> {
        return AudioFileReader.file(path).text();
    }

    private static file(path: string): File {
        return new File(AudioFileReader.toFileUri(path));
    }
}

Container.register(AudioFileReader, () => new AudioFileReader());
