import { SpectrogramException } from '@/Exception';
import { MelFilterBankOptions } from '@/InferenceModel/Spectrogram';

describe('MelFilterBankOptions', () => {
    it('applies the default geometry constants when created without arguments', () => {
        const options = new MelFilterBankOptions();

        expect(options.sampleRateHz).toBe(MelFilterBankOptions.DEFAULT_SAMPLE_RATE_HZ);
        expect(options.nbBands).toBe(MelFilterBankOptions.DEFAULT_NB_BANDS);
        expect(options.frameShiftMs).toBe(MelFilterBankOptions.DEFAULT_FRAME_SHIFT_MS);
        expect(options.frameLengthMs).toBe(MelFilterBankOptions.DEFAULT_FRAME_LENGTH_MS);
    });

    it('rejects a non-positive sample rate', () => {
        expect(() => new MelFilterBankOptions(0)).toThrow(SpectrogramException);
        expect(() => new MelFilterBankOptions(-16000)).toThrow(SpectrogramException);
    });

    it('rejects a non-positive band count', () => {
        expect(() => new MelFilterBankOptions(16000, 0)).toThrow(SpectrogramException);
        expect(() => new MelFilterBankOptions(16000, -80)).toThrow(SpectrogramException);
    });

    it('rejects a non-positive frame shift', () => {
        expect(() => new MelFilterBankOptions(16000, 80, 0)).toThrow(SpectrogramException);
        expect(() => new MelFilterBankOptions(16000, 80, -10)).toThrow(SpectrogramException);
    });

    it('rejects a non-positive frame length', () => {
        expect(() => new MelFilterBankOptions(16000, 80, 10, 0)).toThrow(SpectrogramException);
        expect(() => new MelFilterBankOptions(16000, 80, 10, -25)).toThrow(SpectrogramException);
    });
});
