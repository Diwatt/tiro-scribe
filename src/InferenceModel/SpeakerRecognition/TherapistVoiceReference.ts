import type { ProjectionMatrix } from '@/Math';
import type { Biocode } from './Biocode';

/**
 * TherapistVoiceReference - the voice reference the diarization pass compares
 * every segment against: the enrolled therapist's raw biocode and the master
 * key rotation that turns a session's patient centroid into its persistable
 * biocode. Built once by TherapistEnrollment; the master key never leaves it.
 */
export class TherapistVoiceReference {
    public constructor(
        public readonly therapistUuid: string,
        public readonly biocode: Biocode,
        public readonly patientRotation: ProjectionMatrix,
    ) {}
}
