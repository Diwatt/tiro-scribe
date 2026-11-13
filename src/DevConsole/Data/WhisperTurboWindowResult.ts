/** Dataclass holding the per-window outcome of one Whisper turbo bench mode. */
import { TimingStats } from './TimingStats';

export class WhisperTurboWindowResult {
    private constructor(
        public readonly windowName: string,
        public readonly nbSegments: number,
        public readonly nbEncode: number,
        public readonly nbFillCrossKv: number,
        public readonly nbDecodeSteps: number,
        public readonly nbTokensMatched: number,
        public readonly nbTokensChecked: number,
        public readonly encodeStats: TimingStats,
    ) {}

    public static create(
        windowName: string,
        nbSegments: number,
        nbEncode: number,
        nbFillCrossKv: number,
        nbDecodeSteps: number,
        nbTokensMatched: number,
        nbTokensChecked: number,
        encodeStats: TimingStats,
    ): WhisperTurboWindowResult {
        return new WhisperTurboWindowResult(
            windowName,
            nbSegments,
            nbEncode,
            nbFillCrossKv,
            nbDecodeSteps,
            nbTokensMatched,
            nbTokensChecked,
            encodeStats,
        );
    }
}
