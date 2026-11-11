jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

jest.mock('secure-recorder', () => ({
    SecureRecorder: {
        encryptBytes: jest.fn(),
        encryptFile: jest.fn(),
    },
}));

jest.mock('expo-file-system/legacy', () => ({
    documentDirectory: '/documents/',
    getInfoAsync: jest.fn(),
    readAsStringAsync: jest.fn(),
    readDirectoryAsync: jest.fn(),
}));

jest.mock('expo-crypto', () => ({
    randomUUID: jest.fn(() => 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'),
}));

jest.mock('@/DevConsole/Ingest/AudioSegmentExtractor', () => ({
    AudioSegmentExtractor: {
        SAMPLES_PER_MS: 16,
    },
}));

import { AudioFileEncryptor } from '@/DevConsole/Ingest/AudioFileEncryptor';
import { SourceIngestException } from '@/DevConsole/Ingest/SourceIngestException';
import type { AudioFileReader } from '@/DevConsole/Ingest/AudioFileReader';
import type { FileInfo } from 'expo-file-system/legacy';
import { getInfoAsync } from 'expo-file-system/legacy';
import { SecureRecorder } from 'secure-recorder';

const mockGetInfoAsync = jest.mocked(getInfoAsync);
const mockEncryptFile = jest.mocked(SecureRecorder.encryptFile);

const existingFile = (size: number, uri: string = 'file:///mock'): FileInfo => ({
    uri,
    exists: true,
    isDirectory: false,
    size,
    modificationTime: 0,
});

const missingFile = (): FileInfo => ({
    uri: 'file:///mock',
    exists: false,
    isDirectory: false,
});

/** Builds a minimal RIFF/WAVE header (padded to a full 1024-byte read like a real file), data offset at 44. */
const buildWavHeaderBytes = (sampleRate: number, channels: number, bitsPerSample: number): Uint8Array => {
    const bytes = new Uint8Array(1024);
    const view = new DataView(bytes.buffer);
    bytes.set([0x52, 0x49, 0x46, 0x46], 0); // 'RIFF'
    view.setUint32(4, 36, true);
    bytes.set([0x57, 0x41, 0x56, 0x45], 8); // 'WAVE'
    bytes.set([0x66, 0x6d, 0x74, 0x20], 12); // 'fmt '
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM format
    view.setUint16(22, channels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * channels * (bitsPerSample / 8), true);
    view.setUint16(32, channels * (bitsPerSample / 8), true);
    view.setUint16(34, bitsPerSample, true);
    bytes.set([0x64, 0x61, 0x74, 0x61], 36); // 'data'
    view.setUint32(40, 0, true);

    return bytes;
};

const createEncryptor = (headerBytes: Uint8Array = buildWavHeaderBytes(16_000, 1, 16)): AudioFileEncryptor =>
    new AudioFileEncryptor(
        { readRange: jest.fn().mockResolvedValue(headerBytes) } as unknown as AudioFileReader,
        { debug: jest.fn() } as never,
    );

describe('AudioFileEncryptor duration computation', () => {
    describe('durationFromSamples', () => {
        it('converts 16 000 samples (one second at 16 kHz) to 1 000 ms', () => {
            expect(AudioFileEncryptor.durationFromSamples(16_000)).toBe(1_000);
        });

        it('converts a zero-length input to 0 ms', () => {
            expect(AudioFileEncryptor.durationFromSamples(0)).toBe(0);
        });
    });

    describe('durationFromMono16kPcmBytes', () => {
        it('converts 32 000 bytes (one second of s16le mono 16 kHz) to 1 000 ms', () => {
            expect(AudioFileEncryptor.durationFromMono16kPcmBytes(32_000)).toBe(1_000);
        });

        it('converts a zero-length input to 0 ms', () => {
            expect(AudioFileEncryptor.durationFromMono16kPcmBytes(0)).toBe(0);
        });

        it('converts a partial second proportionally', () => {
            expect(AudioFileEncryptor.durationFromMono16kPcmBytes(16_000)).toBe(500);
        });
    });

    describe('toNativePath', () => {
        it('strips the file:// prefix for native SecureRecorder calls', () => {
            expect(AudioFileEncryptor.toNativePath('file:///data/user/0/files/scene.wav')).toBe(
                '/data/user/0/files/scene.wav',
            );
        });
    });

    describe('encrypt', () => {
        const WAV_PATH = '/data/user/0/files/scene_01.wav';
        const PCM_PATH = '/data/user/0/files/scene_01.pcm';
        const EXPECTED_OUTPUT = '/documents/fixture_a1b2c3d4.dat';

        beforeEach(() => {
            jest.clearAllMocks();
        });

        it('encrypts a canonical WAV natively from its data chunk offset', async () => {
            mockGetInfoAsync.mockImplementation(async (path: string): Promise<FileInfo> =>
                path.startsWith('file:///documents/fixture_') ? existingFile(96_192, path) : existingFile(96_078, path),
            );
            const encryptor = createEncryptor();

            const result = await encryptor.encrypt(WAV_PATH);

            expect(mockEncryptFile).toHaveBeenCalledTimes(1);
            expect(mockEncryptFile).toHaveBeenCalledWith(WAV_PATH, EXPECTED_OUTPUT, 44);
            expect(result.durationMs).toBe(96_034 / 32);
            expect(result.outputFile.path).toBe(EXPECTED_OUTPUT);
            expect(result.outputFile.sizeBytes).toBe(96_192);
        });

        it('rejects a non-canonical WAV (44,1 kHz stereo) with UNSUPPORTED_WAV_FORMAT', async () => {
            mockGetInfoAsync.mockResolvedValue(existingFile(320_000));
            const encryptor = createEncryptor(buildWavHeaderBytes(44_100, 2, 16));

            await expect(encryptor.encrypt(WAV_PATH)).rejects.toThrow(SourceIngestException);
            await expect(encryptor.encrypt(WAV_PATH)).rejects.toThrow('Resample to 16 kHz mono 16-bit PCM first');

            expect(mockEncryptFile).not.toHaveBeenCalled();
        });

        it('encrypts raw PCM directly with a bare native path and a zero offset', async () => {
            mockGetInfoAsync.mockResolvedValue(existingFile(32_000));
            const encryptor = createEncryptor();

            const result = await encryptor.encrypt(PCM_PATH);

            expect(mockEncryptFile).toHaveBeenCalledWith(PCM_PATH, EXPECTED_OUTPUT, 0);
            expect(result.durationMs).toBe(1_000);
        });

        it('rejects with INPUT_FILE_MISSING when the input does not exist', async () => {
            mockGetInfoAsync.mockResolvedValue(missingFile());
            const encryptor = createEncryptor();

            await expect(encryptor.encrypt(WAV_PATH)).rejects.toThrow(SourceIngestException);
            await expect(encryptor.encrypt(WAV_PATH)).rejects.toThrow('Input file not found');

            expect(mockEncryptFile).not.toHaveBeenCalled();
        });

        it('wraps a native encryption failure in ENCRYPTION_FAILED', async () => {
            mockGetInfoAsync.mockResolvedValue(existingFile(32_000));
            mockEncryptFile.mockRejectedValueOnce(new Error('No such file or directory'));
            const encryptor = createEncryptor();

            await expect(encryptor.encrypt(PCM_PATH)).rejects.toThrow('Encryption failed: No such file or directory');
        });
    });
});
