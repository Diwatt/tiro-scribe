import type { SpeechSegment } from '@/InferenceModel/Asr';

/**
 * WhisperFreeDecodeWindowResult - per-window outcome of the free-decode bench,
 * in execution order: the transcript (segments + window text), the counters
 * the report carries, the encode/decode/wall timing split, the window RTF
 * (wall time over the real audio duration) and the generated token stream for
 * the token-level parity against the Mac reference.
 */
export class WhisperFreeDecodeWindowResult {
    public constructor(
        public readonly window: number,
        public readonly audioMs: number,
        public readonly text: string,
        public readonly segments: readonly SpeechSegment[],
        public readonly nbGeneratedTokens: number,
        public readonly nbDecodeSteps: number,
        public readonly isTruncated: boolean,
        public readonly nbLoopBreaks: number,
        public readonly loopBreakMs: number | null,
        public readonly encodeMs: number,
        public readonly decodeMs: number,
        public readonly wallMs: number,
        public readonly rtf: number,
        public readonly tokenIds: readonly number[],
    ) {}
}
