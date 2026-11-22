import { SpectrogramException } from '@/Exception';
import { LogMelSpectrogramOptions } from '@/InferenceModel/Spectrogram';

describe('LogMelSpectrogramOptions', () => {
    it('applies the default geometry constants when created without arguments', () => {
        const options = new LogMelSpectrogramOptions();

        expect(options.sampleRateHz).toBe(LogMelSpectrogramOptions.DEFAULT_SAMPLE_RATE_HZ);
        expect(options.nbBands).toBe(LogMelSpectrogramOptions.DEFAULT_NB_BANDS);
        expect(options.frameShiftMs).toBe(LogMelSpectrogramOptions.DEFAULT_FRAME_SHIFT_MS);
        expect(options.frameLengthMs).toBe(LogMelSpectrogramOptions.DEFAULT_FRAME_LENGTH_MS);
        expect(options.preemphCoeff).toBe(LogMelSpectrogramOptions.DEFAULT_PREEMPH_COEFF);
    });

    it('rejects a non-positive sample rate', () => {
        expect(() => new LogMelSpectrogramOptions(0)).toThrow(SpectrogramException);
        expect(() => new LogMelSpectrogramOptions(-16000)).toThrow(SpectrogramException);
    });

    it('rejects a non-positive band count', () => {
        expect(() => new LogMelSpectrogramOptions(16000, 0)).toThrow(SpectrogramException);
        expect(() => new LogMelSpectrogramOptions(16000, -8)).toThrow(SpectrogramException);
    });

    it('rejects a non-positive frame shift', () => {
        expect(() => new LogMelSpectrogramOptions(16000, 128, 0)).toThrow(SpectrogramException);
        expect(() => new LogMelSpectrogramOptions(16000, 128, -10)).toThrow(SpectrogramException);
    });

    it('rejects a non-positive frame length', () => {
        expect(() => new LogMelSpectrogramOptions(16000, 128, 10, 0)).toThrow(SpectrogramException);
        expect(() => new LogMelSpectrogramOptions(16000, 128, 10, -25)).toThrow(SpectrogramException);
    });

    it('rejects a negative preemphasis coefficient', () => {
        expect(() => new LogMelSpectrogramOptions(16000, 128, 10, 25, -0.1)).toThrow(SpectrogramException);
    });

    it('rejects a preemphasis coefficient at or above one', () => {
        expect(() => new LogMelSpectrogramOptions(16000, 128, 10, 25, 1)).toThrow(SpectrogramException);
        expect(() => new LogMelSpectrogramOptions(16000, 128, 10, 25, 1.5)).toThrow(SpectrogramException);
    });
});
