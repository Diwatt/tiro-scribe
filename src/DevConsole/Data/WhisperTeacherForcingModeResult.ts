import type { TimestampsMode } from '@/InferenceModel/Asr';
import type { TimingStats } from './TimingStats';
import type { WhisperTeacherForcingSegmentResult } from './WhisperTeacherForcingSegmentResult';

/** One timestamps mode across every segment: wall time, RTF, per-method timings and token agreement. */
export class WhisperTeacherForcingModeResult {
    private constructor(
        public readonly timestampsMode: TimestampsMode,
        public readonly audioDurationMs: number,
        public readonly wallMs: number,
        public readonly realTimeFactor: number,
        public readonly encodeStats: TimingStats,
        public readonly crossKvFillStats: TimingStats,
        public readonly decodeStepStats: TimingStats,
        public readonly nbTokensMatched: number,
        public readonly nbTokensChecked: number,
        public readonly segments: readonly WhisperTeacherForcingSegmentResult[],
    ) {}

    /** Derives the RTF and sums the token agreement over the segments. */
    public static create(
        timestampsMode: TimestampsMode,
        audioDurationMs: number,
        wallMs: number,
        encodeStats: TimingStats,
        crossKvFillStats: TimingStats,
        decodeStepStats: TimingStats,
        segments: readonly WhisperTeacherForcingSegmentResult[],
    ): WhisperTeacherForcingModeResult {
        return new WhisperTeacherForcingModeResult(
            timestampsMode,
            audioDurationMs,
            wallMs,
            audioDurationMs > 0 ? wallMs / audioDurationMs : 0,
            encodeStats,
            crossKvFillStats,
            decodeStepStats,
            segments.reduce((sum, segment) => sum + segment.nbTokensMatched, 0),
            segments.reduce((sum, segment) => sum + segment.nbTokensChecked, 0),
            segments,
        );
    }
}
