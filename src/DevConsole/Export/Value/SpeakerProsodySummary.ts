import type { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';
import { Statistics } from '@/Math';

/**
 * SpeakerProsodySummary - the aggregated prosody of one speaker's turns in the
 * encounter export: the median voiced F0 and the averages of the intensity,
 * the rate and the voiced ratio. Zero marks a measure the turn could not take
 * (no voiced frame, no word): it stays out of the aggregates, and an aggregate
 * with no sample left reads null.
 */
export class SpeakerProsodySummary {
    public constructor(
        public readonly nbTurns: number,
        public readonly medianPitchHz: number | null,
        public readonly averageIntensityDbfs: number | null,
        public readonly speakingRateWordsPerMinute: number | null,
        public readonly averageVoicedRatio: number,
    ) {}

    public static of(rows: readonly TurnProsodyMetrics[]): SpeakerProsodySummary {
        return new SpeakerProsodySummary(
            rows.length,
            SpeakerProsodySummary.getMedianPitch(rows),
            SpeakerProsodySummary.getAverageIntensity(rows),
            SpeakerProsodySummary.getAverageRate(rows),
            SpeakerProsodySummary.getAverageVoicedRatio(rows),
        );
    }

    private static getAverageIntensity(rows: readonly TurnProsodyMetrics[]): number | null {
        const values = rows.map((row) => row.getAverageIntensityDbfs()).filter((value) => value !== 0);

        return values.length === 0 ? null : Statistics.getAverage(values);
    }

    private static getAverageRate(rows: readonly TurnProsodyMetrics[]): number | null {
        const values = rows.map((row) => row.getSpeakingRateWordsPerMinute()).filter((value) => value !== 0);

        return values.length === 0 ? null : Statistics.getAverage(values);
    }

    private static getAverageVoicedRatio(rows: readonly TurnProsodyMetrics[]): number {
        return Statistics.getAverage(rows.map((row) => row.getVoicedRatio()));
    }

    private static getMedianPitch(rows: readonly TurnProsodyMetrics[]): number | null {
        const values = rows.map((row) => row.getMedianPitchHz()).filter((value) => value > 0);

        return values.length === 0 ? null : Statistics.getMedian(values);
    }
}
