import { AudioFormat } from '@/Core/AudioFormat';
import { AbstractMelGeometryOptions } from './AbstractMelGeometryOptions';

/**
 * MelFilterBankOptions – geometry of the mel filter bank (speaker reference,
 * Kaldi-style fbank): 16 kHz, 10 ms shift, 25 ms segment, 80 bands.
 */
export class MelFilterBankOptions extends AbstractMelGeometryOptions {
    public static readonly DEFAULT_SAMPLE_RATE_HZ = AudioFormat.SAMPLE_RATE_HZ;
    public static readonly DEFAULT_NB_BANDS = 80;
    public static readonly DEFAULT_FRAME_SHIFT_MS = 10;
    public static readonly DEFAULT_FRAME_LENGTH_MS = 25;

    public constructor(
        sampleRateHz: number = MelFilterBankOptions.DEFAULT_SAMPLE_RATE_HZ,
        nbBands: number = MelFilterBankOptions.DEFAULT_NB_BANDS,
        frameShiftMs: number = MelFilterBankOptions.DEFAULT_FRAME_SHIFT_MS,
        frameLengthMs: number = MelFilterBankOptions.DEFAULT_FRAME_LENGTH_MS,
    ) {
        super(sampleRateHz, nbBands, frameShiftMs, frameLengthMs);
    }
}
