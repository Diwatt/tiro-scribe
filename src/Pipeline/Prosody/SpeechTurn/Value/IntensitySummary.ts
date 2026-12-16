import { Statistics } from '@/Math';

/**
 * IntensitySummary - the dynamics markers of one turn: the number of measured
 * frames, the average of their RMS levels in dBFS and their dispersion. An
 * empty level list reports zero frames, never a NaN.
 */
export class IntensitySummary {
    public constructor(
        public readonly nbFrames: number,
        public readonly averageDbfs: number,
        public readonly dispersionDb: number,
    ) {}

    public static ofLevels(levelsDbfs: readonly number[]): IntensitySummary {
        if (levelsDbfs.length === 0) {
            return new IntensitySummary(0, 0, 0);
        }

        return new IntensitySummary(
            levelsDbfs.length,
            Statistics.getAverageOf(levelsDbfs),
            Statistics.getStandardDeviationOf(levelsDbfs),
        );
    }
}
