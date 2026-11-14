import { SpectrogramException } from '@/Exception';

/**
 * MelSpectrogram – immutable result of a native mel spectrogram computation.
 * Row-major layout: row `frame` starts at `frame * nbBands`.
 */
export class MelSpectrogram {
    private constructor(
        public readonly nbFrames: number,
        public readonly nbBands: number,
        public readonly values: Float32Array,
    ) {}

    public static create(values: Float32Array, nbBands: number): MelSpectrogram {
        if (nbBands <= 0) {
            throw new SpectrogramException(`Band count must be positive, received ${nbBands}`);
        }
        if (values.length === 0) {
            throw new SpectrogramException('Mel spectrogram values are empty');
        }
        if (values.length % nbBands !== 0) {
            throw new SpectrogramException(
                `Mel spectrogram length ${values.length} is not a multiple of band count ${nbBands}`,
            );
        }

        return new MelSpectrogram(values.length / nbBands, nbBands, values);
    }

    /** Decodes the native float32 little-endian buffer into a spectrogram. */
    public static fromNative(raw: ArrayBuffer, nbBands: number): MelSpectrogram {
        if (raw.byteLength % Float32Array.BYTES_PER_ELEMENT !== 0) {
            throw new SpectrogramException(
                `Native spectrogram byte length ${raw.byteLength} is not a multiple of ${Float32Array.BYTES_PER_ELEMENT}`,
            );
        }

        return MelSpectrogram.create(new Float32Array(raw), nbBands);
    }
}
