import type { SpeechSegment } from '../Transcript/SpeechSegment';

/**
 * WhisperRun – outcome of one WhisperTranscriber pass: the dated segments it
 * cut (each carrying its token confidence), how many tokens it generated and
 * decode steps it ran, whether it hit the model memory cap instead of a clean
 * end, and how many repetition loops were broken.
 */
export class WhisperRun {
    public constructor(
        public readonly segments: readonly SpeechSegment[],
        public readonly nbGeneratedTokens: number,
        public readonly nbDecodeSteps: number,
        public readonly isTruncated: boolean,
        public readonly nbLoopBreaks: number,
    ) {}
}
