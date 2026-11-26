import { AudioFormat } from '@/Core/AudioFormat';
import { SpectrogramException } from '@/Exception';
import { AbstractMelGeometryOptions } from './AbstractMelGeometryOptions';

/**
 * LogMelSpectrogramOptions – geometry of the normalized log-mel spectrogram
 * (ASR reference): 16 kHz, 10 ms shift, 25 ms segment, 128 mel bands, 0.97
 * preemphasis.
 */
export class LogMelSpectrogramOptions extends AbstractMelGeometryOptions {
    public static readonly DEFAULT_SAMPLE_RATE_HZ = AudioFormat.SAMPLE_RATE_HZ;
    public static readonly DEFAULT_NB_BANDS = 128;
    public static readonly DEFAULT_FRAME_SHIFT_MS = 10;
    public static readonly DEFAULT_FRAME_LENGTH_MS = 25;
    public static readonly DEFAULT_PREEMPH_COEFF = 0.97;

    public constructor(
        sampleRateHz: number = LogMelSpectrogramOptions.DEFAULT_SAMPLE_RATE_HZ,
        nbBands: number = LogMelSpectrogramOptions.DEFAULT_NB_BANDS,
        frameShiftMs: number = LogMelSpectrogramOptions.DEFAULT_FRAME_SHIFT_MS,
        frameLengthMs: number = LogMelSpectrogramOptions.DEFAULT_FRAME_LENGTH_MS,
        public readonly preemphCoeff: number = LogMelSpectrogramOptions.DEFAULT_PREEMPH_COEFF,
    ) {
        super(sampleRateHz, nbBands, frameShiftMs, frameLengthMs);
        if (preemphCoeff < 0 || preemphCoeff >= 1) {
            throw new SpectrogramException(`Preemphasis coefficient must be in [0, 1[, received ${preemphCoeff}`);
        }
    }
}
