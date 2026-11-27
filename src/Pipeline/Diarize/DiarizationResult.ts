import type { Biocode } from '@/InferenceModel/SpeakerRecognition';

/**
 * DiarizationResult - the outcome of one diarization pass: every turn
 * attributed (zero loss, in the type the caller works on) plus the aggregated
 * patient biocode when at least one measured patient phrase was embedded,
 * null when no patient voice was found.
 */
export class DiarizationResult<T> {
    public constructor(
        public readonly attributedTurns: readonly T[],
        public readonly patientBiocode: Biocode | null,
    ) {}
}
