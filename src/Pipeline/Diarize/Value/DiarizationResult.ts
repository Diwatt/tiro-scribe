import type { Biocode } from '@/InferenceModel/SpeakerRecognition';
import type { PhraseVoiceprint } from './PhraseVoiceprint';

/**
 * DiarizationResult - the outcome of one diarization pass: every turn
 * attributed (zero loss) plus the aggregated patient biocode, null when no
 * patient voice was found. The phrase voiceprints travel with it so a caller
 * can run a session-wide correction without re-embedding.
 */
export class DiarizationResult<T> {
    public constructor(
        public readonly attributedTurns: readonly T[],
        public readonly patientBiocode: Biocode | null,
        public readonly voiceprints: readonly PhraseVoiceprint[] = [],
    ) {}
}
