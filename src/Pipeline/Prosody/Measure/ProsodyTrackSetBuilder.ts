import { Container } from '@/Core/Container';
import { Statistics } from '@/Math';
import type { ArticulationSample } from '../Reading/Value/ArticulationSample';
import type { ArticulationSelection } from '../Reading/Value/ArticulationSelection';
import type { ProsodyTurn } from '../Reading/Value/ProsodyTurn';
import { ProsodyTrackSet } from './Value/ProsodyTrackSet';
import { MeasureScale } from './Value/MeasureScale';
import { ProsodyMeasurePolicy } from './Value/ProsodyMeasurePolicy';
import { ProsodyTrack } from './Value/ProsodyTrack';

/**
 * ProsodyTrackSetBuilder - the three curves: pitch and intensity per minute,
 * articulation per five minutes. Pitch reads surviving pitch turns and
 * articulation surviving merged turns; a gap repeats the last value, the scales frame
 * the values with the policy padding.
 */
export class ProsodyTrackSetBuilder {
    public constructor(private readonly policy: ProsodyMeasurePolicy) {}

    public build(
        durationMs: number,
        prosodyTurns: readonly ProsodyTurn[],
        pitchTurns: readonly ProsodyTurn[],
        articulationSelection: ArticulationSelection,
    ): ProsodyTrackSet {
        return new ProsodyTrackSet(
            this.getPitchTrack(durationMs, pitchTurns),
            this.getArticulationTrack(durationMs, articulationSelection.samples),
            this.getIntensityTrack(durationMs, prosodyTurns),
        );
    }

    private getArticulationTrack(durationMs: number, samples: readonly ArticulationSample[]): ProsodyTrack {
        const nbBins = this.getNbBins(durationMs, this.policy.curveResolution.articulationBinMs);
        const buckets = this.getSampleBuckets(samples, this.policy.curveResolution.articulationBinMs, nbBins);
        const values = ProsodyTrack.fillGaps(
            Array.from({ length: nbBins }, (_, index) => {
                const bucket = buckets.get(index) ?? [];
                if (bucket.length === 0) {
                    return null;
                }
                const totalSyllables = Statistics.getSum(bucket.map((sample) => sample.nbSyllables));
                const totalPhonationMs = Statistics.getSum(bucket.map((sample) => sample.phonationMs));
                if (totalPhonationMs <= 0) {
                    return null;
                }

                return totalSyllables / (totalPhonationMs / 1000);
            }),
        );
        const scale = MeasureScale.fromArticulationValues(
            values,
            this.policy.curveResolution.articulationPadding,
            this.policy.curveResolution.minArticulationScaleMax,
        );

        return new ProsodyTrack(values, scale.min, scale.max);
    }

    private getBuckets(turns: readonly ProsodyTurn[], binMs: number, nbBins: number): Map<number, ProsodyTurn[]> {
        const buckets = new Map<number, ProsodyTurn[]>();
        for (const turn of turns) {
            const index = Math.min(nbBins - 1, Math.max(0, Math.floor(turn.turn.startTime / binMs)));
            const bucket = buckets.get(index) ?? [];
            bucket.push(turn);
            buckets.set(index, bucket);
        }

        return buckets;
    }

    private getIntensityTrack(durationMs: number, prosodyTurns: readonly ProsodyTurn[]): ProsodyTrack {
        const measuredTurns = prosodyTurns.filter((turn) => turn.isMeasured());
        const nbBins = this.getNbBins(durationMs, this.policy.curveResolution.pitchBinMs);
        const buckets = this.getBuckets(measuredTurns, this.policy.curveResolution.pitchBinMs, nbBins);
        const values = ProsodyTrack.fillGaps(
            Array.from({ length: nbBins }, (_, index) => {
                const bucket = buckets.get(index) ?? [];
                if (bucket.length === 0) {
                    return null;
                }

                return Statistics.getAverage(bucket.map((turn) => turn.row.getAverageIntensityDbfs()));
            }),
        );
        const scale = MeasureScale.fromIntensityValues(values, this.policy.curveResolution.trackPadding);

        return new ProsodyTrack(values, scale.min, scale.max);
    }

    private getNbBins(durationMs: number, binMs: number): number {
        return Math.max(1, Math.ceil(durationMs / binMs));
    }

    private getPitchTrack(durationMs: number, pitchTurns: readonly ProsodyTurn[]): ProsodyTrack {
        const nbBins = this.getNbBins(durationMs, this.policy.curveResolution.pitchBinMs);
        const buckets = this.getBuckets(pitchTurns, this.policy.curveResolution.pitchBinMs, nbBins);
        const values = ProsodyTrack.fillGaps(
            Array.from({ length: nbBins }, (_, index) => {
                const bucket = buckets.get(index) ?? [];
                if (bucket.length === 0) {
                    return null;
                }

                return Statistics.getMedian(bucket.map((turn) => turn.row.getMedianPitchHz()));
            }),
        );
        const scale = MeasureScale.fromPitchValues(values, this.policy.curveResolution.trackPadding);

        return new ProsodyTrack(values, scale.min, scale.max);
    }

    private getSampleBuckets(
        samples: readonly ArticulationSample[],
        binMs: number,
        nbBins: number,
    ): Map<number, ArticulationSample[]> {
        const buckets = new Map<number, ArticulationSample[]>();
        for (const sample of samples) {
            const index = Math.min(nbBins - 1, Math.max(0, Math.floor(sample.startTime / binMs)));
            const bucket = buckets.get(index) ?? [];
            bucket.push(sample);
            buckets.set(index, bucket);
        }

        return buckets;
    }


}

Container.register(ProsodyTrackSetBuilder, () => new ProsodyTrackSetBuilder(Container.get(ProsodyMeasurePolicy)));
