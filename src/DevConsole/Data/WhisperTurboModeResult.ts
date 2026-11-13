import type { TimingStats } from './TimingStats';
import type { WhisperTurboWindowResult } from './WhisperTurboWindowResult';

/** Dataclass holding one decoding mode's outcome across all bench windows. */
export class WhisperTurboModeResult {
    private constructor(
        public readonly mode: string,
        public readonly audioDurationMs: number,
        public readonly totalDurationMs: number,
        public readonly rtf: number,
        public readonly encodeStats: TimingStats,
        public readonly fillCrossKvStats: TimingStats,
        public readonly decodeStepStats: TimingStats,
        public readonly nbTokensMatched: number,
        public readonly nbTokensChecked: number,
        public readonly windows: readonly WhisperTurboWindowResult[],
    ) {}

    public static create(
        mode: string,
        audioDurationMs: number,
        totalDurationMs: number,
        encodeStats: TimingStats,
        fillCrossKvStats: TimingStats,
        decodeStepStats: TimingStats,
        nbTokensMatched: number,
        nbTokensChecked: number,
        windows: readonly WhisperTurboWindowResult[],
    ): WhisperTurboModeResult {
        const rtf = audioDurationMs > 0 ? totalDurationMs / audioDurationMs : 0;

        return new WhisperTurboModeResult(
            mode,
            audioDurationMs,
            totalDurationMs,
            rtf,
            encodeStats,
            fillCrossKvStats,
            decodeStepStats,
            nbTokensMatched,
            nbTokensChecked,
            windows,
        );
    }
}
