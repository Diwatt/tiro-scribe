import type { SpeechSegment } from '../Transcript/SpeechSegment';
import type { AsrTranscriptionReport } from './AsrTranscriptionReport';

/**
 * AsrTranscription - outcome of one engine transcribe call: the dated
 * segments (bounds relative to the handed audio start), the transcript
 * language the caller imposed, the generated token stream the segments were
 * decoded from (bench parity and WER debugging) and the call report. The
 * language is always imposed — an engine never free-detects one, so there is
 * nothing to measure.
 */
export class AsrTranscription {
    public constructor(
        public readonly segments: readonly SpeechSegment[],
        public readonly languageTag: string | null,
        public readonly tokenIds: readonly number[],
        public readonly report: AsrTranscriptionReport,
    ) {}
}
