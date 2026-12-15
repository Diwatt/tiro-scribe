import { Container } from '@/Core/Container';
import { Statistics } from '@/Math';
import { EncounterProsodyTracks } from './Value/EncounterProsodyTracks';
import { MeasureScale } from './Value/MeasureScale';
import { ProsodyMeasurePolicy } from './Value/ProsodyMeasurePolicy';
import { ProsodyTrack } from './Value/ProsodyTrack';
import type { ProsodyTurn } from './Value/ProsodyTurn';

/**
 * ProsodyTrackBuilder - the three curves of one encounter: the subject's pitch
 * and intensity per minute and its pace per five minutes, each bin aggregated
 * over the valid subject turns that start in it. The pitch curve takes the
 * turns surviving the adaptive pitch selection; a gap repeats the last measured
 * value (leading gaps take the first one), an empty curve stays empty, and the
 * scales frame the values with the policy padding.
 */
export class ProsodyTrackBuilder {
    public constructor(private readonly policy: ProsodyMeasurePolicy) {}

    public build(
        durationMs: number,
        prosodyTurns: readonly ProsodyTurn[],
        pitchTurns: readonly ProsodyTurn[],
    ): EncounterProsodyTracks {
        return new EncounterProsodyTracks(
            this.getPitchTrackOf(durationMs, pitchTurns),
            this.getPaceTrackOf(durationMs, prosodyTurns),
            this.getIntensityTrackOf(durationMs, prosodyTurns),
        );
    }

    private fillGaps(values: readonly (number | null)[]): number[] {
        let carried: number | null = null;
        for (const value of values) {
            if (value !== null) {
                carried = value;
                break;
            }
        }
        if (carried == null) {
            return [];
        }
        const filled: number[] = [];
        for (const value of values) {
            if (value !== null) {
                carried = value;
            }
            filled.push(carried);
        }

        return filled;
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
        const measuredTurns = prosodyTurns.filter((turn) => turn.row.getNbFrames() > 0);
        const nbBins = this.getNbBinsOf(durationMs, this.policy.pitchBinMs);
        const buckets = this.getBucketsOf(measuredTurns, this.policy.pitchBinMs, nbBins);
        const values = this.fillGaps(
            Array.from({ length: nbBins }, (_, index) => {
                const bucket = buckets.get(index) ?? [];
                if (bucket.length === 0) {
                    return null;
                }

                return Statistics.getAverageOf(bucket.map((turn) => turn.row.getAverageIntensityDbfs()));
            }),
        );
        const scale = ProsodyTrackBuilder.getIntensityScaleOf(values, this.policy.trackPadding);

        return new ProsodyTrack(values, scale.min, scale.max);
    }

    private getNbBinsOf(durationMs: number, binMs: number): number {
        return Math.max(1, Math.ceil(durationMs / binMs));
    }

    private getPaceTrackOf(durationMs: number, prosodyTurns: readonly ProsodyTurn[]): ProsodyTrack {
        const validTurns = prosodyTurns.filter((turn) => {
            const wordsPerMinute = turn.row.getSpeakingRateWordsPerMinute();

            return wordsPerMinute > 0 && this.policy.isPaceInBounds(wordsPerMinute);
        });
        const nbBins = this.getNbBinsOf(durationMs, this.policy.paceBinMs);
        const buckets = this.getBucketsOf(validTurns, this.policy.paceBinMs, nbBins);
        const values = this.fillGaps(
            Array.from({ length: nbBins }, (_, index) => {
                const bucket = buckets.get(index) ?? [];
                if (bucket.length === 0) {
                    return null;
                }

                return Statistics.getWeightedAverageOf(
                    bucket.map((turn) => turn.row.getSpeakingRateWordsPerMinute()),
                    bucket.map((turn) => turn.getDurationMs()),
                );
            }),
        );

        return new ProsodyTrack(
            values,
            0,
            ProsodyTrackBuilder.getPaceScaleMaxOf(values, this.policy.trackPadding, this.policy.minPaceScaleMax),
        );
    }

    private getPitchTrackOf(durationMs: number, pitchTurns: readonly ProsodyTurn[]): ProsodyTrack {
        const nbBins = this.getNbBinsOf(durationMs, this.policy.pitchBinMs);
        const buckets = this.getBucketsOf(pitchTurns, this.policy.pitchBinMs, nbBins);
        const values = this.fillGaps(
            Array.from({ length: nbBins }, (_, index) => {
                const bucket = buckets.get(index) ?? [];
                if (bucket.length === 0) {
                    return null;
                }

                return Statistics.getMedianOf(bucket.map((turn) => turn.row.getMedianPitchHz()));
            }),
        );
        const scale = ProsodyTrackBuilder.getPitchScaleOf(values, this.policy.trackPadding);

        return new ProsodyTrack(values, scale.min, scale.max);
    }

    private static getIntensityScaleOf(values: readonly number[], trackPadding: number): MeasureScale {
        if (values.length === 0) {
            return new MeasureScale(0, 1);
        }

        return new MeasureScale(
            Math.floor(Math.min(...values) - trackPadding),
            Math.ceil(Math.max(...values) + trackPadding),
        );
    }

    private static getPaceScaleMaxOf(values: readonly number[], trackPadding: number, minPaceScaleMax: number): number {
        const maxValue = values.length === 0 ? 0 : Math.max(...values);
        const padded = Math.ceil((maxValue + trackPadding) / 10) * 10;

        return Math.max(minPaceScaleMax, padded);
    }

    private static getPitchScaleOf(values: readonly number[], trackPadding: number): MeasureScale {
        if (values.length === 0) {
            return new MeasureScale(0, 1);
        }

        return new MeasureScale(
            Math.max(0, Math.floor(Math.min(...values) - trackPadding)),
            Math.ceil(Math.max(...values) + trackPadding),
        );
    }
}

Container.register(ProsodyTrackBuilder, () => new ProsodyTrackBuilder(Container.get(ProsodyMeasurePolicy)));
