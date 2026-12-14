/**
 * IntensitySummary - the dynamics markers of one turn measured on the raw PCM:
 * the RMS level of every frame in dBFS, its average and its dispersion across
 * the frames. A silent frame reads as the silence floor, never -Infinity, and a
 * buffer shorter than one frame reports zero frames instead of a NaN.
 */
export class IntensitySummary {
    /** The floor of a silent frame: -120 dBFS, the level of digital silence. */
    public static readonly SILENCE_FLOOR_DBFS = -120;

    public constructor(
        public readonly nbFrames: number,
        public readonly averageDbfs: number,
        public readonly dispersionDb: number,
    ) {}

    public static of(samples: Float32Array, frameSamples: number): IntensitySummary {
        const nbFrames = IntensitySummary.getNbFramesOf(samples, frameSamples);
        if (nbFrames === 0) {
            return new IntensitySummary(0, 0, 0);
        }
        const levels: number[] = [];
        for (let frameIndex = 0; frameIndex < nbFrames; frameIndex++) {
            levels.push(IntensitySummary.getRmsDbfsOf(samples, frameIndex * frameSamples, frameSamples));
        }
        const averageDbfs = IntensitySummary.getAverageOf(levels);

        return new IntensitySummary(nbFrames, averageDbfs, IntensitySummary.getStandardDeviationOf(levels, averageDbfs));
    }

    private static getAverageOf(values: readonly number[]): number {
        let sum = 0;
        for (const value of values) {
            sum += value;
        }

        return sum / values.length;
    }

    private static getNbFramesOf(samples: Float32Array, frameSamples: number): number {
        if (frameSamples <= 0) {
            return 0;
        }

        return Math.floor(samples.length / frameSamples);
    }

    private static getRmsDbfsOf(samples: Float32Array, offset: number, frameSamples: number): number {
        let sumOfSquares = 0;
        for (let index = offset; index < offset + frameSamples; index++) {
            const sample = samples[index] as number;
            sumOfSquares += sample * sample;
        }
        const rms = Math.sqrt(sumOfSquares / frameSamples);
        if (rms <= 0) {
            return IntensitySummary.SILENCE_FLOOR_DBFS;
        }

        return Math.max(IntensitySummary.SILENCE_FLOOR_DBFS, 20 * Math.log10(rms));
    }

    private static getStandardDeviationOf(values: readonly number[], average: number): number {
        let sumOfSquares = 0;
        for (const value of values) {
            const deviation = value - average;
            sumOfSquares += deviation * deviation;
        }

        return Math.sqrt(sumOfSquares / values.length);
    }
}
