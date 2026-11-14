import type { SpeechSegment } from '../Transcript/SpeechSegment';
import type { AsrTranscribeDiagnostics } from './AsrTranscribeDiagnostics';

/**
 * AsrTranscription - outcome of one engine transcribe call: the dated
 * segments (bounds relative to the handed audio start), the language the
 * engine settled on with its probability (null when the engine cannot
 * measure it) and the call diagnostics.
 */
export class AsrTranscription {
    public constructor(
        public readonly segments: readonly SpeechSegment[],
        public readonly languageTag: string | null,
        public readonly languageProbability: number | null,
        public readonly diagnostics: AsrTranscribeDiagnostics,
    ) {}
}
