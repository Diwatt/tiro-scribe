import type { SpeechSegment } from '../Transcript/SpeechSegment';
import type { AsrTranscribeReport } from './AsrTranscribeReport';

/**
 * AsrTranscription - outcome of one engine transcribe call: the dated
 * segments (bounds relative to the handed audio start), the transcript
 * language the caller imposed and the call report. The language is always
 * imposed — an engine never free-detects one, so there is nothing to measure.
 */
export class AsrTranscription {
    public constructor(
        public readonly segments: readonly SpeechSegment[],
        public readonly languageTag: string | null,
        public readonly report: AsrTranscribeReport,
    ) {}
}
