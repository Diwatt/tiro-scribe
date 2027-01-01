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

jest.mock('expo-crypto', () => ({
    randomUUID: jest.fn(() => 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'),
}));

// The gate's global mock replaces the whole module: restore the real one so the
// class-based API runs against jest-expo's in-memory filesystem.
jest.mock('expo-file-system', () => jest.requireActual('expo-file-system'));

import { File, Paths } from 'expo-file-system';
import { SecureRecorder } from 'secure-recorder';
import { AudioFileEncryptor } from '@/Scenario/AudioFileEncryptor';
import { ScenarioException } from '@/Scenario/Exception/ScenarioException';
import type { WavReader } from '@/Scenario/WavReader';

const mockEncryptFile = jest.mocked(SecureRecorder.encryptFile);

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

const DEFAULT_HEADER_BYTES = buildWavHeaderBytes(16_000, 1, 16);

const createEncryptor = (): AudioFileEncryptor =>
    new AudioFileEncryptor({} as unknown as WavReader, { debug: jest.fn() } as never);

describe('AudioFileEncryptor', () => {
    describe('getDurationMsOfPcmBytes', () => {
        it('converts 32 000 bytes (one second of s16le mono 16 kHz) to 1 000 ms', () => {
            expect(AudioFileEncryptor.getDurationMsOfPcmBytes(32_000)).toBe(1_000);
        });

        it('converts a zero-length input to 0 ms', () => {
            expect(AudioFileEncryptor.getDurationMsOfPcmBytes(0)).toBe(0);
        });

        it('converts a partial second proportionally', () => {
            expect(AudioFileEncryptor.getDurationMsOfPcmBytes(16_000)).toBe(500);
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
        const INPUT_SIZE_BYTES = 96_078;
        const OUTPUT_SIZE_BYTES = 96_192;
        const EXPECTED_OUTPUT_PATH = `${AudioFileEncryptor.toNativePath(Paths.document.uri)}fixture_a1b2c3d4.dat`;

        const seededFile = (barePath: string): File => new File(`file://${barePath}`);

        const seedInput = (barePath: string, sizeBytes: number, headerBytes?: Uint8Array): void => {
            const file = seededFile(barePath);
            file.parentDirectory.create({ intermediates: true, idempotent: true });
            const content = new Uint8Array(sizeBytes);
            if (headerBytes !== undefined) {
                content.set(headerBytes.subarray(0, Math.min(sizeBytes, headerBytes.length)));
            }
            file.write(content);
        };

        beforeEach(() => {
            jest.clearAllMocks();
            for (const barePath of [WAV_PATH, PCM_PATH, EXPECTED_OUTPUT_PATH]) {
                const file = seededFile(barePath);
                if (file.exists) {
                    file.delete();
                }
            }
        });

        it('encrypts a canonical WAV natively from its data chunk offset', async () => {
            seedInput(WAV_PATH, INPUT_SIZE_BYTES, DEFAULT_HEADER_BYTES);
            seedInput(EXPECTED_OUTPUT_PATH, OUTPUT_SIZE_BYTES);
            const encryptor = createEncryptor();

            const result = await encryptor.encrypt(WAV_PATH);

            expect(mockEncryptFile).toHaveBeenCalledTimes(1);
            expect(mockEncryptFile).toHaveBeenCalledWith(WAV_PATH, EXPECTED_OUTPUT_PATH, 44);
            expect(result.durationMs).toBe((INPUT_SIZE_BYTES - 44) / 32);
            expect(result.source.sizeBytes).toBe(INPUT_SIZE_BYTES);
            expect(result.encrypted.path).toBe(EXPECTED_OUTPUT_PATH);
            expect(result.encrypted.sizeBytes).toBe(OUTPUT_SIZE_BYTES);
        });

        it('rejects a non-canonical WAV (44,1 kHz stereo) with UNSUPPORTED_WAV_FORMAT', async () => {
            seedInput(WAV_PATH, 320_000, buildWavHeaderBytes(44_100, 2, 16));
            const encryptor = createEncryptor();

            await expect(encryptor.encrypt(WAV_PATH)).rejects.toThrow(ScenarioException);
            await expect(encryptor.encrypt(WAV_PATH)).rejects.toThrow('Resample to 16 kHz mono 16-bit PCM first');
            await expect(encryptor.encrypt(WAV_PATH)).rejects.toMatchObject({ code: 'UNSUPPORTED_WAV_FORMAT' });

            expect(mockEncryptFile).not.toHaveBeenCalled();
        });

        it('encrypts raw PCM directly with a bare native path and a zero offset', async () => {
            seedInput(PCM_PATH, 32_000);
            const encryptor = createEncryptor();

            const result = await encryptor.encrypt(PCM_PATH);

            expect(mockEncryptFile).toHaveBeenCalledWith(PCM_PATH, EXPECTED_OUTPUT_PATH, 0);
            expect(result.durationMs).toBe(1_000);
        });

        it('rejects with INPUT_FILE_MISSING when the input does not exist', async () => {
            const encryptor = createEncryptor();

            await expect(encryptor.encrypt(WAV_PATH)).rejects.toThrow(ScenarioException);
            await expect(encryptor.encrypt(WAV_PATH)).rejects.toThrow('Input file not found');

            expect(mockEncryptFile).not.toHaveBeenCalled();
        });

        it('wraps a native encryption failure in ENCRYPTION_FAILED', async () => {
            seedInput(PCM_PATH, 32_000);
            mockEncryptFile.mockRejectedValueOnce(new Error('No such file or directory'));
            const encryptor = createEncryptor();

            await expect(encryptor.encrypt(PCM_PATH)).rejects.toThrow('Encryption failed: No such file or directory');
        });

        it('reports a zero encrypted size when the native call wrote no file', async () => {
            seedInput(PCM_PATH, 32_000);
            const encryptor = createEncryptor();

            const result = await encryptor.encrypt(PCM_PATH);

            expect(result.encrypted.sizeBytes).toBe(0);
        });

        it('encrypts every given path in order', async () => {
            seedInput(PCM_PATH, 32_000);
            seedInput(WAV_PATH, INPUT_SIZE_BYTES, DEFAULT_HEADER_BYTES);
            const encryptor = createEncryptor();

            const results = await encryptor.encryptAll([PCM_PATH, WAV_PATH]);

            expect(results.map((result) => result.source.path)).toEqual([PCM_PATH, WAV_PATH]);
            expect(mockEncryptFile).toHaveBeenCalledTimes(2);
        });
    });
});
