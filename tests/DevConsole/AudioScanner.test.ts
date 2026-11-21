jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

// The gate's global mock replaces the whole module: restore the real one so the
// class-based API runs against jest-expo's in-memory filesystem.
jest.mock('expo-file-system', () => jest.requireActual('expo-file-system'));

import { Directory, File, Paths } from 'expo-file-system';
import { AudioFileReader } from '@/DevConsole/Ingest/AudioFileReader';
import { AudioScanner } from '@/DevConsole/Ingest/AudioScanner';

const DIRECTORY = '/data/user/0/com.tiroscribe.app/files';
const SOURCE_WAV = `${DIRECTORY}/speech_thomas_16k.wav`;
const SOURCE_WAV_SIZE_BYTES = 96_078;
const ENCRYPTED_FILE = new File(`${Paths.document.uri}speech_thomas_16k.wav.dat`);

const seedSourceFile = (path: string, sizeBytes: number): void => {
    const file = new File(AudioFileReader.toFileUri(path));
    file.parentDirectory.create({ intermediates: true, idempotent: true });
    file.write(new Uint8Array(sizeBytes));
};

describe('AudioScanner', () => {
    beforeEach(() => {
        const folder = new Directory(AudioFileReader.toFileUri(DIRECTORY));
        if (folder.exists) {
            folder.delete();
        }
        if (ENCRYPTED_FILE.exists) {
            ENCRYPTED_FILE.delete();
        }
    });

    it('returns an empty list when the directory does not exist', async () => {
        const entries = await new AudioScanner().scan(DIRECTORY);

        expect(entries).toEqual([]);
    });

    it('keeps only audio files with their bare path and source size', async () => {
        seedSourceFile(SOURCE_WAV, SOURCE_WAV_SIZE_BYTES);
        seedSourceFile(`${DIRECTORY}/notes.txt`, 20);
        seedSourceFile(`${DIRECTORY}/mel_filters.json`, 4);

        const entries = await new AudioScanner().scan(DIRECTORY);

        expect(entries).toHaveLength(1);
        expect(entries[0].name).toBe('speech_thomas_16k.wav');
        expect(entries[0].path).toBe(SOURCE_WAV);
        expect(entries[0].sizeBytes).toBe(SOURCE_WAV_SIZE_BYTES);
    });

    it('reports the encrypted sibling when the .dat already exists in documents', async () => {
        seedSourceFile(SOURCE_WAV, SOURCE_WAV_SIZE_BYTES);
        ENCRYPTED_FILE.parentDirectory.create({ intermediates: true, idempotent: true });
        ENCRYPTED_FILE.write(new Uint8Array(192_078));

        const entries = await new AudioScanner().scan(DIRECTORY);

        expect(entries[0].encryptedPath).toBe(ENCRYPTED_FILE.uri);
        expect(entries[0].isEncrypted()).toBe(true);
    });

    it('reports no encrypted sibling when the .dat is missing', async () => {
        seedSourceFile(SOURCE_WAV, SOURCE_WAV_SIZE_BYTES);

        const entries = await new AudioScanner().scan(DIRECTORY);

        expect(entries[0].encryptedPath).toBeNull();
        expect(entries[0].isEncrypted()).toBe(false);
    });
});
