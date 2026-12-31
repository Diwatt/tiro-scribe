import { SpectrogramException } from '@/Exception';
import { MelFilterBankGeometry } from '@/InferenceModel/Spectrogram';

describe('MelFilterBankGeometry', () => {
    it('applies the default geometry constants when created without arguments', () => {
        const options = new MelFilterBankGeometry();

        expect(options.sampleRateHz).toBe(MelFilterBankGeometry.DEFAULT_SAMPLE_RATE_HZ);
        expect(options.nbBands).toBe(MelFilterBankGeometry.DEFAULT_NB_BANDS);
        expect(options.frameShiftMs).toBe(MelFilterBankGeometry.DEFAULT_FRAME_SHIFT_MS);
        expect(options.frameLengthMs).toBe(MelFilterBankGeometry.DEFAULT_FRAME_LENGTH_MS);
    });

    it('rejects a non-positive sample rate', () => {
        expect(() => new MelFilterBankGeometry(0)).toThrow(SpectrogramException);
        expect(() => new MelFilterBankGeometry(-16000)).toThrow(SpectrogramException);
    });

    it('rejects a non-positive band count', () => {
        expect(() => new MelFilterBankGeometry(16000, 0)).toThrow(SpectrogramException);
        expect(() => new MelFilterBankGeometry(16000, -80)).toThrow(SpectrogramException);
    });

    it('rejects a non-positive frame shift', () => {
        expect(() => new MelFilterBankGeometry(16000, 80, 0)).toThrow(SpectrogramException);
        expect(() => new MelFilterBankGeometry(16000, 80, -10)).toThrow(SpectrogramException);
    });

    it('rejects a non-positive frame length', () => {
        expect(() => new MelFilterBankGeometry(16000, 80, 10, 0)).toThrow(SpectrogramException);
        expect(() => new MelFilterBankGeometry(16000, 80, 10, -25)).toThrow(SpectrogramException);
    });
});
