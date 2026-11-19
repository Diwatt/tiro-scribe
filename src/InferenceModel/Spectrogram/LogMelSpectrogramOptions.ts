import { AudioFormat } from '@/Core/AudioFormat';
import { SpectrogramException } from '@/Exception';
import { AbstractMelGeometryOptions } from './AbstractMelGeometryOptions';

/**
 * LogMelSpectrogramOptions – geometry of the normalized log-mel spectrogram
 * (ASR reference): 16 kHz, 10 ms shift, 25 ms window, 128 mel bands, 0.97
 * preemphasis.
 */
export class LogMelSpectrogramOptions extends AbstractMelGeometryOptions {
    public static readonly DEFAULT_SAMPLE_RATE_HZ = AudioFormat.SAMPLE_RATE_HZ;
    public static readonly DEFAULT_NB_BANDS = 128;
    public static readonly DEFAULT_FRAME_SHIFT_MS = 10;
    public static readonly DEFAULT_FRAME_LENGTH_MS = 25;
    public static readonly DEFAULT_PREEMPH_COEFF = 0.97;

    private constructor(
        sampleRateHz: number,
        nbBands: number,
        frameShiftMs: number,
        frameLengthMs: number,
        public readonly preemphCoeff: number,
    ) {
        super(sampleRateHz, nbBands, frameShiftMs, frameLengthMs);
        if (preemphCoeff < 0 || preemphCoeff >= 1) {
            throw new SpectrogramException(`Preemphasis coefficient must be in [0, 1[, received ${preemphCoeff}`);
        }
    }

    public static create(
        sampleRateHz: number = LogMelSpectrogramOptions.DEFAULT_SAMPLE_RATE_HZ,
        nbBands: number = LogMelSpectrogramOptions.DEFAULT_NB_BANDS,
        frameShiftMs: number = LogMelSpectrogramOptions.DEFAULT_FRAME_SHIFT_MS,
        frameLengthMs: number = LogMelSpectrogramOptions.DEFAULT_FRAME_LENGTH_MS,
        preemphCoeff: number = LogMelSpectrogramOptions.DEFAULT_PREEMPH_COEFF,
    ): LogMelSpectrogramOptions {
        return new LogMelSpectrogramOptions(sampleRateHz, nbBands, frameShiftMs, frameLengthMs, preemphCoeff);
    }
}
