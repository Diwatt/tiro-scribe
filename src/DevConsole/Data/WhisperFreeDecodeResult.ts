import type { WhisperFreeDecodeWindowResult } from './WhisperFreeDecodeWindowResult';

/**
 * WhisperFreeDecodeResult - the whole free-decode bench run: the engine
 * identity it exercised, the programs it loaded, the totals (audio, wall, RTF,
 * loop breaks) and the per-window outcomes in execution order.
 */
export class WhisperFreeDecodeResult {
    public constructor(
        public readonly identityName: string,
        public readonly identityVersion: string,
        public readonly encoderFile: string,
        public readonly stateFile: string,
        public readonly language: string,
        public readonly loadLatencyMs: number,
        public readonly audioDurationMs: number,
        public readonly wallMs: number,
        public readonly rtf: number,
        public readonly nbLoopBreaks: number,
        public readonly windows: readonly WhisperFreeDecodeWindowResult[],
    ) {}
}
