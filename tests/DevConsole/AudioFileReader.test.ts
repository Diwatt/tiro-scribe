jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

// The gate's global mock replaces the whole module: restore the real one so the
// class-based API runs against jest-expo's in-memory filesystem.
jest.mock('expo-file-system', () => jest.requireActual('expo-file-system'));

import { File } from 'expo-file-system';
import { AudioFileReader } from '@/DevConsole/Ingest/AudioFileReader';

const RAW_DEVICE_PATH = '/data/user/0/com.tiroscribe.app/files/speech_thomas_16k.wav';

describe('AudioFileReader', () => {
    const FILE_BYTES = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const reader = new AudioFileReader();

    const seededFile = (): File => new File(AudioFileReader.toFileUri(RAW_DEVICE_PATH));

    const seedFile = (bytes: Uint8Array): void => {
        const file = seededFile();
        file.parentDirectory.create({ intermediates: true, idempotent: true });
        file.write(bytes);
    };

    beforeEach(() => {
        const file = seededFile();
        if (file.exists) {
            file.delete();
        }
    });

    describe('readBytes', () => {
        it('reads the file bytes through a bare path', async () => {
            seedFile(FILE_BYTES);

            expect(await reader.readBytes(RAW_DEVICE_PATH)).toEqual(FILE_BYTES);
        });

        it('reads the file bytes through an already-schemed URI', async () => {
            seedFile(FILE_BYTES);

            expect(await reader.readBytes(`file://${RAW_DEVICE_PATH}`)).toEqual(FILE_BYTES);
        });
    });

    describe('readRange', () => {
        it('reads a bounded byte range at the requested offset', async () => {
            seedFile(FILE_BYTES);

            expect(await reader.readRange(RAW_DEVICE_PATH, 2, 3)).toEqual(new Uint8Array([3, 4, 5]));
        });

        it('truncates the range at the end of the file', async () => {
            seedFile(FILE_BYTES);

            expect(await reader.readRange(RAW_DEVICE_PATH, 6, 8)).toEqual(new Uint8Array([7, 8]));
        });

        it('returns no bytes when the offset sits past the end of the file', async () => {
            seedFile(FILE_BYTES);

            expect(await reader.readRange(RAW_DEVICE_PATH, 64, 8)).toEqual(new Uint8Array([]));
        });
    });

    describe('readText', () => {
        it('reads the file text content', async () => {
            seedFile(new Uint8Array([109, 111, 100, 101, 108])); // "model"

            expect(await reader.readText(RAW_DEVICE_PATH)).toBe('model');
        });
    });

    describe('toFileUri', () => {
        it('prefixes raw device paths with the file scheme', () => {
            expect(AudioFileReader.toFileUri(RAW_DEVICE_PATH)).toBe(`file://${RAW_DEVICE_PATH}`);
        });

        it('keeps paths that already carry the file scheme', () => {
            const uri = `file://${RAW_DEVICE_PATH}`;

            expect(AudioFileReader.toFileUri(uri)).toBe(uri);
        });
    });
});
