import { AsrTranscriptionReport } from '../../Contract/AsrTranscriptionReport';
import type { TokenGenerationReport } from '../../Contract/Value/TokenGenerationReport';
import type { SpeechSegment } from '../../Transcript/SpeechSegment';

/**
 * WhisperTranscriptionResult – outcome of one WhisperTranscriber pass: the dated
 * segments, the token counts, decode steps, the truncation and loop-break
 * outcome, the generated token stream and the encode/decode wall time split.
 */
export class WhisperTranscriptionResult {
    public constructor(
        public readonly segments: readonly SpeechSegment[],
        public readonly generation: TokenGenerationReport,
        public readonly tokenIds: readonly number[],
        public readonly encodeMs: number,
        public readonly decodeMs: number,
    ) {}

    /** The report of the transcribe call this run came from: one encode per
     * segment, the call wall time added to the generation counters. */
    public buildReport(wallMs: number): AsrTranscriptionReport {
        return new AsrTranscriptionReport(1, this.generation, this.encodeMs, this.decodeMs, wallMs);
    }
}
