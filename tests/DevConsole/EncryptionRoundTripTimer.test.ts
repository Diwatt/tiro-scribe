import { SecureRecorder } from 'secure-recorder';
import { PcmSampleConverter } from '@/Math';
import { EncryptionRoundTripTimer } from '@/DevConsole/Benchmark/EncryptionRoundTripTimer';

const timer = new EncryptionRoundTripTimer(new PcmSampleConverter());

jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(),
    },
}));

jest.mock('secure-recorder', () => ({
    SecureRecorder: {
        encryptBytes: jest.fn().mockResolvedValue(undefined),
        openDecryptedStream: jest.fn(),
    },
}));

const ONE_SECOND_OF_SAMPLES = 16_000;

const createStream = (nbChunks: number): { readNext: jest.Mock; close: jest.Mock } => {
    const readNext = jest.fn();
    for (let index = 0; index < nbChunks; index += 1) {
        readNext.mockResolvedValueOnce({ data: new Uint8Array(16), isLast: false });
    }
    readNext.mockResolvedValueOnce({ data: new Uint8Array(16), isLast: true });
    const close = jest.fn().mockResolvedValue(undefined);

    return { readNext, close };
};

describe(EncryptionRoundTripTimer, () => {
    beforeEach(() => {
        (SecureRecorder.encryptBytes as jest.Mock).mockClear();
        (SecureRecorder.openDecryptedStream as jest.Mock).mockClear();
    });

    it('encrypts the concatenated waveforms and times the sequential decrypted read', async () => {
        const stream = createStream(1);
        (SecureRecorder.openDecryptedStream as jest.Mock).mockResolvedValue(stream);
        const waveforms = [new Float32Array(ONE_SECOND_OF_SAMPLES), new Float32Array(ONE_SECOND_OF_SAMPLES)];

        const timing = await timer.measure(waveforms);

        const [bytes, path] = (SecureRecorder.encryptBytes as jest.Mock).mock.calls[0] as [
            Uint8Array,
            string,
        ];
        expect(path).toContain('encryption_round_trip.dat');
        expect(bytes).toBeInstanceOf(Uint8Array);
        expect(bytes.length).toBe(2 * ONE_SECOND_OF_SAMPLES * 2);
        expect(SecureRecorder.openDecryptedStream).toHaveBeenCalledWith(path);
        expect(stream.readNext).toHaveBeenCalledTimes(2);
        expect(stream.close).toHaveBeenCalledTimes(1);
        expect(timing.audioDurationMs).toBe(2000);
        expect(timing.nbBytes).toBe(2 * ONE_SECOND_OF_SAMPLES * 2);
        expect(timing.encryptMs).toBeGreaterThanOrEqual(0);
        expect(timing.decryptMs).toBeGreaterThanOrEqual(0);
    });

    it('closes the decrypted stream when a read fails', async () => {
        const stream = { readNext: jest.fn().mockRejectedValue(new Error('tag mismatch')), close: jest.fn() };
        (SecureRecorder.openDecryptedStream as jest.Mock).mockResolvedValue(stream);

        await expect(timer.measure([new Float32Array(ONE_SECOND_OF_SAMPLES)])).rejects.toThrow('tag mismatch');
        expect(stream.close).toHaveBeenCalledTimes(1);
    });
});
