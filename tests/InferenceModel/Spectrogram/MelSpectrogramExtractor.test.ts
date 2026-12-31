import { TiroDsp } from 'tiro-dsp';
import { SpectrogramException } from '@/Exception';
import { LogMelSpectrogramGeometry, MelFilterBankGeometry, MelSpectrogramExtractor } from '@/InferenceModel/Spectrogram';

let mockDsp: { computeLogMelSpectrogram: jest.Mock; computeMelFilterBank: jest.Mock };

jest.mock('tiro-dsp', () => ({
    TiroDsp: class {
        public computeLogMelSpectrogram(...args: unknown[]): Promise<ArrayBuffer> {
            return mockDsp.computeLogMelSpectrogram(...args);
        }

        public computeMelFilterBank(...args: unknown[]): Promise<ArrayBuffer> {
            return mockDsp.computeMelFilterBank(...args);
        }
    },
}));

describe('MelSpectrogramExtractor', () => {
    const createFloat32Buffer = (values: number[]): ArrayBuffer => {
        const buffer = new ArrayBuffer(values.length * Float32Array.BYTES_PER_ELEMENT);
        new Float32Array(buffer).set(values);

        return buffer;
    };

    const createExtractor = (): MelSpectrogramExtractor => new MelSpectrogramExtractor(new TiroDsp());

    it('forwards log-mel geometry and little-endian PCM bytes, wrapping the payload in a spectrogram', async () => {
        mockDsp = {
            computeLogMelSpectrogram: jest.fn().mockResolvedValue(createFloat32Buffer([0.5, 0.25, 0.75, 1.25])),
            computeMelFilterBank: jest.fn(),
        };
        const options = new LogMelSpectrogramGeometry(16000, 2, 10, 25, 0.97);

        const spectrogram = await createExtractor().extractLogMelSpectrogram(Int16Array.from([1, 256]), options);

        expect(mockDsp.computeLogMelSpectrogram).toHaveBeenCalledTimes(1);
        const [pcm16, sampleRateHz, nbBands, frameShiftMs, frameLengthMs, preemphCoeff] =
            mockDsp.computeLogMelSpectrogram.mock.calls[0];
        expect(Array.from(pcm16)).toEqual([1, 0, 0, 1]);
        expect(sampleRateHz).toBe(16000);
        expect(nbBands).toBe(2);
        expect(frameShiftMs).toBe(10);
        expect(frameLengthMs).toBe(25);
        expect(preemphCoeff).toBe(0.97);
        expect(spectrogram.nbBands).toBe(2);
        expect(Array.from(spectrogram.values)).toEqual([0.5, 0.25, 0.75, 1.25]);
        expect(spectrogram.nbFrames).toBe(2);
    });

    it('forwards filter-bank geometry with frame shift before frame length', async () => {
        mockDsp = {
            computeLogMelSpectrogram: jest.fn(),
            computeMelFilterBank: jest.fn().mockResolvedValue(createFloat32Buffer([1, 2, 3, 4])),
        };
        const options = new MelFilterBankGeometry(16000, 4, 10, 25);

        const spectrogram = await createExtractor().extractMelFilterBank(Int16Array.from([-1, 512]), options);

        expect(mockDsp.computeMelFilterBank).toHaveBeenCalledTimes(1);
        const [pcm16, sampleRateHz, nbBands, frameShiftMs, frameLengthMs] = mockDsp.computeMelFilterBank.mock.calls[0];
        expect(Array.from(pcm16)).toEqual([255, 255, 0, 2]);
        expect(sampleRateHz).toBe(16000);
        expect(nbBands).toBe(4);
        expect(frameShiftMs).toBe(10);
        expect(frameLengthMs).toBe(25);
        expect(spectrogram.nbBands).toBe(4);
        expect(Array.from(spectrogram.values)).toEqual([1, 2, 3, 4]);
        expect(spectrogram.nbFrames).toBe(1);
    });

    it('rejects empty log-mel PCM before reaching TiroDsp', async () => {
        mockDsp = {
            computeLogMelSpectrogram: jest.fn(),
            computeMelFilterBank: jest.fn(),
        };
        const options = new LogMelSpectrogramGeometry(16000, 2, 10, 25, 0.97);

        await expect(createExtractor().extractLogMelSpectrogram(new Int16Array(0), options)).rejects.toThrow(
            SpectrogramException,
        );
        expect(mockDsp.computeLogMelSpectrogram).not.toHaveBeenCalled();
    });

    it('rejects empty filter-bank PCM before reaching TiroDsp', async () => {
        mockDsp = {
            computeLogMelSpectrogram: jest.fn(),
            computeMelFilterBank: jest.fn(),
        };
        const options = new MelFilterBankGeometry(16000, 4, 10, 25);

        await expect(createExtractor().extractMelFilterBank(new Int16Array(0), options)).rejects.toThrow(
            SpectrogramException,
        );
        expect(mockDsp.computeMelFilterBank).not.toHaveBeenCalled();
    });

    it('propagates TiroDsp rejections', async () => {
        mockDsp = {
            computeLogMelSpectrogram: jest.fn().mockRejectedValue(new Error('NATIVE_DSP_FAILED')),
            computeMelFilterBank: jest.fn(),
        };
        const options = new LogMelSpectrogramGeometry(16000, 2, 10, 25, 0.97);

        await expect(createExtractor().extractLogMelSpectrogram(Int16Array.from([1, 256]), options)).rejects.toThrow(
            'NATIVE_DSP_FAILED',
        );
    });
});
