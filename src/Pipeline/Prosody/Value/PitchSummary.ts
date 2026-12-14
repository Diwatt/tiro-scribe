import type { PitchEstimate } from '@/InferenceModel/Pitch';

/**
 * PitchSummary - the melody markers of one turn reduced from the CREPE frame
 * estimates: median F0 over the voiced frames, dispersion in semitones around
 * that median, and the voiced share of every analysed frame. A turn without a
 * voiced frame has no measurable pitch: the values stay 0, never a NaN.
 */
export class PitchSummary {
    /** One octave in semitones: the scale the dispersion is expressed in. */
    public static readonly SEMITONES_PER_OCTAVE = 12;

    public constructor(
        public readonly nbFrames: number,
        public readonly voicedRatio: number,
        public readonly medianHz: number,
        public readonly dispersionSemitones: number,
    ) {}

    public static of(estimates: readonly PitchEstimate[]): PitchSummary {
        const nbFrames = estimates.length;
        if (nbFrames === 0) {
            return new PitchSummary(0, 0, 0, 0);
        }
        const voicedHz = PitchSummary.getVoicedHzOf(estimates);
        if (voicedHz.length === 0) {
            return new PitchSummary(nbFrames, 0, 0, 0);
        }
        const medianHz = PitchSummary.getMedianOf(voicedHz);

        return new PitchSummary(
            nbFrames,
            voicedHz.length / nbFrames,
            medianHz,
            PitchSummary.getDispersionOf(voicedHz, medianHz),
        );
    }

    private static getDispersionOf(voicedHz: readonly number[], medianHz: number): number {
        let sumOfSquares = 0;
        for (const hz of voicedHz) {
            const semitones = PitchSummary.SEMITONES_PER_OCTAVE * Math.log2(hz / medianHz);
            sumOfSquares += semitones * semitones;
        }

        return Math.sqrt(sumOfSquares / voicedHz.length);
    }

    private static getMedianOf(sortedValues: readonly number[]): number {
        const middle = Math.floor(sortedValues.length / 2);
        if (sortedValues.length % 2 === 1) {
            return sortedValues[middle] as number;
        }

        return ((sortedValues[middle - 1] as number) + (sortedValues[middle] as number)) / 2;
    }

    private static getVoicedHzOf(estimates: readonly PitchEstimate[]): number[] {
        return estimates
            .filter((estimate) => estimate.hz > 0)
            .map((estimate) => estimate.hz)
            .sort((first, second) => first - second);
    }
}
