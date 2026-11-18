import { SecureRecorder } from 'secure-recorder';
import { PcmSampleConverter } from '@/Math';
import { BenchDecryptProbe } from '@/DevConsole/Benchmark/BenchDecryptProbe';

const mockConverter = new PcmSampleConverter();

jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => mockConverter),
    },
}));

jest.mock('secure-recorder', () => ({
    SecureRecorder: {
        encryptBytes: jest.fn().mockResolvedValue('/cache/bench_decrypt_probe.dat'),
        openDecryptedStream: jest.fn(),
    },
}));

const ONE_SECOND_OF_SAMPLES = 16_000;

const makeReader = (nbChunks: number): { readNext: jest.Mock; close: jest.Mock } => {
    const readNext = jest.fn();
    for (let index = 0; index < nbChunks; index += 1) {
        readNext.mockResolvedValueOnce({ data: new Uint8Array(16), isLast: false });
    }
    readNext.mockResolvedValueOnce({ data: new Uint8Array(16), isLast: true });
    const close = jest.fn().mockResolvedValue(undefined);

    return { readNext, close };
};

describe(BenchDecryptProbe, () => {
    beforeEach(() => {
        (SecureRecorder.encryptBytes as jest.Mock).mockClear();
        (SecureRecorder.openDecryptedStream as jest.Mock).mockClear();
    });

    it('encrypts the concatenated windows and times the sequential read-back', async () => {
        const reader = makeReader(1);
        (SecureRecorder.openDecryptedStream as jest.Mock).mockResolvedValue(reader);
        const waveforms = new Map<number, Float32Array>([
            [1, new Float32Array(ONE_SECOND_OF_SAMPLES)],
            [2, new Float32Array(ONE_SECOND_OF_SAMPLES)],
        ]);

        const result = await BenchDecryptProbe.run([1, 2], waveforms);

        const [bytes, path] = (SecureRecorder.encryptBytes as jest.Mock).mock.calls[0] as [
            Uint8Array,
            string,
        ];
        expect(path).toContain('bench_decrypt_probe.dat');
        expect(bytes).toBeInstanceOf(Uint8Array);
        expect(bytes.length).toBe(2 * ONE_SECOND_OF_SAMPLES * 2);
        expect(SecureRecorder.openDecryptedStream).toHaveBeenCalledWith(path);
        expect(reader.readNext).toHaveBeenCalledTimes(2);
        expect(reader.close).toHaveBeenCalledTimes(1);
        expect(result.audioMs).toBe(2000);
        expect(result.bytes).toBe(2 * ONE_SECOND_OF_SAMPLES * 2);
        expect(result.encryptMs).toBeGreaterThanOrEqual(0);
        expect(result.decryptMs).toBeGreaterThanOrEqual(0);
    });

    it('throws when a window waveform is missing instead of probing a shorter stream', async () => {
        const reader = makeReader(1);
        (SecureRecorder.openDecryptedStream as jest.Mock).mockResolvedValue(reader);
        const waveforms = new Map<number, Float32Array>([[1, new Float32Array(ONE_SECOND_OF_SAMPLES)]]);

        await expect(BenchDecryptProbe.run([1, 2], waveforms)).rejects.toThrow('window 2');
        expect(SecureRecorder.encryptBytes).not.toHaveBeenCalled();
    });
});
