import { Container } from '@/Core/Container';
import { Statistics } from '@/Math';
import type { ArticulationSample } from '../Reading/Value/ArticulationSample';
import type { ArticulationSelection } from '../Reading/Value/ArticulationSelection';
import type { ProsodyTurn } from '../Reading/Value/ProsodyTurn';
import { EncounterProsodyTracks } from './Value/EncounterProsodyTracks';
import { MeasureScale } from './Value/MeasureScale';
import { ProsodyMeasurePolicy } from './Value/ProsodyMeasurePolicy';
import { ProsodyTrack } from './Value/ProsodyTrack';

/**
 * ProsodyTrackBuilder - the three curves: pitch and intensity per minute,
 * articulation per five minutes. Pitch reads surviving pitch turns and
 * articulation surviving merged turns; a gap repeats the last value, the scales frame
 * the values with the policy padding.
 */
export class ProsodyTrackBuilder {
    public constructor(private readonly policy: ProsodyMeasurePolicy) {}

    public build(
        durationMs: number,
        prosodyTurns: readonly ProsodyTurn[],
        pitchTurns: readonly ProsodyTurn[],
        articulationSelection: ArticulationSelection,
    ): EncounterProsodyTracks {
        return new EncounterProsodyTracks(
            this.getPitchTrackOf(durationMs, pitchTurns),
            this.getArticulationTrackOf(durationMs, articulationSelection.samples),
            this.getIntensityTrackOf(durationMs, prosodyTurns),
        );
    }

    private getArticulationTrackOf(durationMs: number, samples: readonly ArticulationSample[]): ProsodyTrack {
        const nbBins = this.getNbBinsOf(durationMs, this.policy.articulationBinMs);
        const buckets = this.getSampleBucketsOf(samples, this.policy.articulationBinMs, nbBins);
        const values = ProsodyTrack.fillGaps(
            Array.from({ length: nbBins }, (_, index) => {
                const bucket = buckets.get(index) ?? [];
                if (bucket.length === 0) {
                    return null;
                }
                const totalSyllables = Statistics.getSumOf(bucket.map((sample) => sample.nbSyllables));
                const totalPhonationMs = Statistics.getSumOf(bucket.map((sample) => sample.phonationMs));
                if (totalPhonationMs <= 0) {
                    return null;
                }

                return totalSyllables / (totalPhonationMs / 1000);
            }),
        );
        const scale = MeasureScale.fromArticulationValues(
            values,
            this.policy.articulationPadding,
            this.policy.minArticulationScaleMax,
        );

        return new ProsodyTrack(values, scale.min, scale.max);
    }

    private getBucketsOf(turns: readonly ProsodyTurn[], binMs: number, nbBins: number): Map<number, ProsodyTurn[]> {
        const buckets = new Map<number, ProsodyTurn[]>();
        for (const turn of turns) {
            const index = Math.min(nbBins - 1, Math.max(0, Math.floor(turn.turn.startTime / binMs)));
            const bucket = buckets.get(index) ?? [];
            bucket.push(turn);
            buckets.set(index, bucket);
        }

        return buckets;
    }

    private getIntensityTrackOf(durationMs: number, prosodyTurns: readonly ProsodyTurn[]): ProsodyTrack {
        const measuredTurns = prosodyTurns.filter((turn) => turn.isMeasured());
        const nbBins = this.getNbBinsOf(durationMs, this.policy.pitchBinMs);
        const buckets = this.getBucketsOf(measuredTurns, this.policy.pitchBinMs, nbBins);
        const values = ProsodyTrack.fillGaps(
            Array.from({ length: nbBins }, (_, index) => {
                const bucket = buckets.get(index) ?? [];
                if (bucket.length === 0) {
                    return null;
                }

                return Statistics.getAverageOf(bucket.map((turn) => turn.row.getAverageIntensityDbfs()));
            }),
        );
        const scale = MeasureScale.fromIntensityValues(values, this.policy.trackPadding);

        return new ProsodyTrack(values, scale.min, scale.max);
    }

    private getNbBinsOf(durationMs: number, binMs: number): number {
        return Math.max(1, Math.ceil(durationMs / binMs));
    }

    private getPitchTrackOf(durationMs: number, pitchTurns: readonly ProsodyTurn[]): ProsodyTrack {
        const nbBins = this.getNbBinsOf(durationMs, this.policy.pitchBinMs);
        const buckets = this.getBucketsOf(pitchTurns, this.policy.pitchBinMs, nbBins);
        const values = ProsodyTrack.fillGaps(
            Array.from({ length: nbBins }, (_, index) => {
                const bucket = buckets.get(index) ?? [];
                if (bucket.length === 0) {
                    return null;
                }

                return Statistics.getMedianOf(bucket.map((turn) => turn.row.getMedianPitchHz()));
            }),
        );
        const scale = MeasureScale.fromPitchValues(values, this.policy.trackPadding);

        return new ProsodyTrack(values, scale.min, scale.max);
    }

    private getSampleBucketsOf(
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

Container.register(ProsodyTrackBuilder, () => new ProsodyTrackBuilder(Container.get(ProsodyMeasurePolicy)));
