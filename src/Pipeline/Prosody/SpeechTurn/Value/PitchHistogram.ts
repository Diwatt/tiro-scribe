import type { PitchEstimate } from '@/InferenceModel/Pitch';
import { Statistics } from '@/Math';

/**
 * PitchHistogram - compact voiced-frame F0 distribution of one turn: 77 counts
 * on 0.5-semitone bins from 50 Hz to 450 Hz. No raw frame is stored; summing the
 * histograms of surviving turns gives the encounter p10-p90 range with linear
 * interpolation inside the target bin.
 */
export class PitchHistogram {
    public static readonly BIN_WIDTH_SEMITONES = 0.5;
    public static readonly NB_BINS = 77;
    public static readonly MIN_FREQUENCY_HZ = 50;
    public static readonly MAX_FREQUENCY_HZ = 450;
    private static readonly SEMITONES_PER_OCTAVE = 12;

    public constructor(public readonly counts: readonly number[]) {}

    public static ofEstimates(estimates: readonly PitchEstimate[]): PitchHistogram {
        const counts = new Array<number>(PitchHistogram.NB_BINS).fill(0);
        const maxSemitones =
            PitchHistogram.SEMITONES_PER_OCTAVE *
            Math.log2(PitchHistogram.MAX_FREQUENCY_HZ / PitchHistogram.MIN_FREQUENCY_HZ);
        for (const estimate of estimates) {
            if (estimate.hz <= 0) {
                continue;
            }
            const semitones =
                PitchHistogram.SEMITONES_PER_OCTAVE * Math.log2(estimate.hz / PitchHistogram.MIN_FREQUENCY_HZ);
            if (semitones < 0 || semitones > maxSemitones) {
                continue;
            }
            const index = Math.min(
                PitchHistogram.NB_BINS - 1,
                Math.floor(semitones / PitchHistogram.BIN_WIDTH_SEMITONES),
            );
            counts[index] = (counts[index] as number) + 1;
        }

        return new PitchHistogram(counts);
    }

    /** Sums the histograms of the surviving turns; a single legacy null aborts the reconstruction. */
    public static mergeHistograms(histograms: readonly (readonly number[] | null)[]): PitchHistogram | null {
        if (histograms.length === 0) {
            return null;
        }
        const counts = new Array<number>(PitchHistogram.NB_BINS).fill(0);
        for (const histogram of histograms) {
            if (histogram === null || histogram.length !== PitchHistogram.NB_BINS) {
                return null;
            }
            for (let index = 0; index < PitchHistogram.NB_BINS; index++) {
                counts[index] = (counts[index] as number) + (histogram[index] ?? 0);
            }
        }

        return new PitchHistogram(counts);
    }

    public getPercentileSemitonesOf(percentile: number): number {
        const total = this.getTotalFrames();
        if (total <= 0) {
            return 0;
        }
        const clamped = Math.max(0, Math.min(100, percentile));
        const rank = (clamped / 100) * total;
        let cumulative = 0;
        for (let index = 0; index < this.counts.length; index++) {
            const count = this.counts[index] as number;
            if (count <= 0) {
                continue;
            }
            if (rank <= cumulative + count) {
                const fraction = Math.max(0, Math.min(1, (rank - cumulative) / count));

                return (index + fraction) * PitchHistogram.BIN_WIDTH_SEMITONES;
            }
            cumulative += count;
        }

        return this.counts.length * PitchHistogram.BIN_WIDTH_SEMITONES;
    }

    /** Median voiced F0 in hertz from the interpolated 50th percentile, or null without frames. */
    public getMedianHz(): number | null {
        if (this.getTotalFrames() <= 0) {
            return null;
        }

        return PitchHistogram.MIN_FREQUENCY_HZ * 2 ** (this.getPercentileSemitonesOf(50) / PitchHistogram.SEMITONES_PER_OCTAVE);
    }

    public getRangeSemitones(): number | null {
        if (this.getTotalFrames() <= 0) {
            return null;
        }

        return this.getPercentileSemitonesOf(90) - this.getPercentileSemitonesOf(10);
    }

    public getTotalFrames(): number {
        return Statistics.getSumOf(this.counts);
    }
}
