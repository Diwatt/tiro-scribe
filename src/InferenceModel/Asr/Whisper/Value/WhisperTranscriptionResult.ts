import { AsrTranscriptionReport } from '../../Contract/AsrTranscriptionReport';
import type { SpeechSegment } from '../../Transcript/SpeechSegment';

/**
 * WhisperTranscriptionResult – outcome of one WhisperTranscriber pass: the dated segments it
 * cut (each carrying its token confidence), how many tokens it generated and
 * how many of them were Whisper special tokens, decode steps it ran, whether
 * it stopped without a clean end (memory cap or broken loop), how many loops
 * were broken and where the last one was cut (segment time of the last emitted
 * timestamp, null when none was emitted), the generated token stream the
 * segments were decoded from, and the encode/decode wall time split (decode
 * covers memorize + the whole loop).
 */
export class WhisperTranscriptionResult {
    public constructor(
        public readonly segments: readonly SpeechSegment[],
        public readonly nbGeneratedTokens: number,
        public readonly nbSpecialTokens: number,
        public readonly nbDecodeSteps: number,
        public readonly isTruncated: boolean,
        public readonly nbLoopBreaks: number,
        public readonly loopBreakMs: number | null,
        public readonly tokenIds: readonly number[],
        public readonly encodeMs: number,
        public readonly decodeMs: number,
    ) {}

    /** The report of the transcribe call this run came from: one encode per
     * segment, the call wall time added to the generation counters. */
    public buildReport(wallMs: number): AsrTranscriptionReport {
        return new AsrTranscriptionReport(
            1,
            this.nbDecodeSteps,
            this.nbGeneratedTokens,
            this.nbSpecialTokens,
            this.isTruncated,
            this.nbLoopBreaks,
            this.loopBreakMs,
            this.encodeMs,
            this.decodeMs,
            wallMs,
        );
    }
}
