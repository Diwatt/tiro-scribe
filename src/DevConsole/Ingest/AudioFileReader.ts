import { File, FileMode } from 'expo-file-system';
import { Container } from '@/Core/Container';

/** Reads files from disk as bytes or text, without interpreting them. Accepts bare POSIX paths or file:// URIs. */
export class AudioFileReader {
    private static readonly FILE_SCHEME = 'file://';

    /** expo-file-system needs a file:// URI; the console forms take bare paths. */
    public static toFileUri(path: string): string {
        return path.startsWith(AudioFileReader.FILE_SCHEME) ? path : `${AudioFileReader.FILE_SCHEME}${path}`;
    }

    public async readBytes(path: string): Promise<Uint8Array> {
        return AudioFileReader.getFile(path).bytes();
    }

    /** Reads `length` bytes from `position`, so a large file never enters the JS heap whole. */
    public async readRange(path: string, position: number, length: number): Promise<Uint8Array> {
        const handle = AudioFileReader.getFile(path).open(FileMode.ReadOnly);
        try {
            handle.offset = position;

            return await handle.readBytes(length);
        } finally {
            handle.close();
        }
    }

    public async readText(path: string): Promise<string> {
        return AudioFileReader.getFile(path).text();
    }

    private static getFile(path: string): File {
        return new File(AudioFileReader.toFileUri(path));
    }
}

Container.register(AudioFileReader, () => new AudioFileReader());
