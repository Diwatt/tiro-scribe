import type { TimingStats } from './TimingStats';

/** Call counts, reference-token agreement and encode timings of one window, in one timestamps mode. */
export class WhisperTeacherForcingWindowResult {
    public constructor(
        public readonly windowName: string,
        public readonly nbSegments: number,
        public readonly nbEncodes: number,
        public readonly nbCrossKvFills: number,
        public readonly nbDecodeSteps: number,
        public readonly nbTokensMatched: number,
        public readonly nbTokensChecked: number,
        public readonly encodeStats: TimingStats,
    ) {}
}
