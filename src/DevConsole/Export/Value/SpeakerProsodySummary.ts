import type { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';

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
            SpeakerProsodySummary.getMedianPitchOf(rows),
            SpeakerProsodySummary.getAverageIntensityOf(rows),
            SpeakerProsodySummary.getAverageRateOf(rows),
            SpeakerProsodySummary.getAverageVoicedRatioOf(rows),
        );
    }

    private static getAverageIntensityOf(rows: readonly TurnProsodyMetrics[]): number | null {
        const values = rows.map((row) => row.getAverageIntensityDbfs()).filter((value) => value !== 0);
        if (values.length === 0) {
            return null;
        }

        return SpeakerProsodySummary.getSumOf(values) / values.length;
    }

    private static getAverageRateOf(rows: readonly TurnProsodyMetrics[]): number | null {
        const values = rows.map((row) => row.getSpeakingRateWordsPerMinute()).filter((value) => value !== 0);
        if (values.length === 0) {
            return null;
        }

        return SpeakerProsodySummary.getSumOf(values) / values.length;
    }

    private static getAverageVoicedRatioOf(rows: readonly TurnProsodyMetrics[]): number {
        return SpeakerProsodySummary.getSumOf(rows.map((row) => row.getVoicedRatio())) / rows.length;
    }

    private static getMedianPitchOf(rows: readonly TurnProsodyMetrics[]): number | null {
        const values = rows
            .map((row) => row.getMedianPitchHz())
            .filter((value) => value > 0)
            .sort((first, second) => first - second);
        if (values.length === 0) {
            return null;
        }
        const middle = Math.floor(values.length / 2);
        if (values.length % 2 === 1) {
            return values[middle] as number;
        }

        return ((values[middle - 1] as number) + (values[middle] as number)) / 2;
    }

    private static getSumOf(values: readonly number[]): number {
        let sum = 0;
        for (const value of values) {
            sum += value;
        }

        return sum;
    }
}
