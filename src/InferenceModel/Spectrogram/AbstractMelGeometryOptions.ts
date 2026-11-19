import { SpectrogramException } from '@/Exception';

/**
 * AbstractMelGeometryOptions – shared frame geometry of mel computations: sample rate,
 * band count, frame shift and frame length in milliseconds.
 */
export abstract class AbstractMelGeometryOptions {
    protected constructor(
        public readonly sampleRateHz: number,
        public readonly nbBands: number,
        public readonly frameShiftMs: number,
        public readonly frameLengthMs: number,
    ) {
        if (sampleRateHz <= 0) {
            throw new SpectrogramException(`Sample rate must be positive, received ${sampleRateHz}`);
        }
        if (nbBands <= 0) {
            throw new SpectrogramException(`Band count must be positive, received ${nbBands}`);
        }
        if (frameShiftMs <= 0) {
            throw new SpectrogramException(`Frame shift must be positive, received ${frameShiftMs}`);
        }
        if (frameLengthMs <= 0) {
            throw new SpectrogramException(`Frame length must be positive, received ${frameLengthMs}`);
        }
    }
}
