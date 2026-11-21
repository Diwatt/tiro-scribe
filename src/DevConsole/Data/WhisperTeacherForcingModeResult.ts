import type { TimestampsMode } from '@/InferenceModel/Asr';
import type { TimingStats } from './TimingStats';
import type { WhisperTeacherForcingWindowResult } from './WhisperTeacherForcingWindowResult';

/** One timestamps mode across every window: wall time, RTF, per-method timings and token agreement. */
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
        public readonly windows: readonly WhisperTeacherForcingWindowResult[],
    ) {}

    /** Derives the RTF and sums the token agreement over the windows. */
    public static create(
        timestampsMode: TimestampsMode,
        audioDurationMs: number,
        wallMs: number,
        encodeStats: TimingStats,
        crossKvFillStats: TimingStats,
        decodeStepStats: TimingStats,
        windows: readonly WhisperTeacherForcingWindowResult[],
    ): WhisperTeacherForcingModeResult {
        return new WhisperTeacherForcingModeResult(
            timestampsMode,
            audioDurationMs,
            wallMs,
            audioDurationMs > 0 ? wallMs / audioDurationMs : 0,
            encodeStats,
            crossKvFillStats,
            decodeStepStats,
            windows.reduce((sum, window) => sum + window.nbTokensMatched, 0),
            windows.reduce((sum, window) => sum + window.nbTokensChecked, 0),
            windows,
        );
    }
}
