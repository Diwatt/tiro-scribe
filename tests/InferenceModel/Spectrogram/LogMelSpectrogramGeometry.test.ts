import { SpectrogramException } from '@/Exception';
import { LogMelSpectrogramGeometry } from '@/InferenceModel/Spectrogram';

describe('LogMelSpectrogramGeometry', () => {
    it('applies the default geometry constants when created without arguments', () => {
        const options = new LogMelSpectrogramGeometry();

        expect(options.sampleRateHz).toBe(LogMelSpectrogramGeometry.DEFAULT_SAMPLE_RATE_HZ);
        expect(options.nbBands).toBe(LogMelSpectrogramGeometry.DEFAULT_NB_BANDS);
        expect(options.frameShiftMs).toBe(LogMelSpectrogramGeometry.DEFAULT_FRAME_SHIFT_MS);
        expect(options.frameLengthMs).toBe(LogMelSpectrogramGeometry.DEFAULT_FRAME_LENGTH_MS);
        expect(options.preemphCoeff).toBe(LogMelSpectrogramGeometry.DEFAULT_PREEMPH_COEFF);
    });

    it('rejects a non-positive sample rate', () => {
        expect(() => new LogMelSpectrogramGeometry(0)).toThrow(SpectrogramException);
        expect(() => new LogMelSpectrogramGeometry(-16000)).toThrow(SpectrogramException);
    });

    it('rejects a non-positive band count', () => {
        expect(() => new LogMelSpectrogramGeometry(16000, 0)).toThrow(SpectrogramException);
        expect(() => new LogMelSpectrogramGeometry(16000, -8)).toThrow(SpectrogramException);
    });

    it('rejects a non-positive frame shift', () => {
        expect(() => new LogMelSpectrogramGeometry(16000, 128, 0)).toThrow(SpectrogramException);
        expect(() => new LogMelSpectrogramGeometry(16000, 128, -10)).toThrow(SpectrogramException);
    });

    it('rejects a non-positive frame length', () => {
        expect(() => new LogMelSpectrogramGeometry(16000, 128, 10, 0)).toThrow(SpectrogramException);
        expect(() => new LogMelSpectrogramGeometry(16000, 128, 10, -25)).toThrow(SpectrogramException);
    });

    it('rejects a negative preemphasis coefficient', () => {
        expect(() => new LogMelSpectrogramGeometry(16000, 128, 10, 25, -0.1)).toThrow(SpectrogramException);
    });

    it('rejects a preemphasis coefficient at or above one', () => {
        expect(() => new LogMelSpectrogramGeometry(16000, 128, 10, 25, 1)).toThrow(SpectrogramException);
        expect(() => new LogMelSpectrogramGeometry(16000, 128, 10, 25, 1.5)).toThrow(SpectrogramException);
    });
});
