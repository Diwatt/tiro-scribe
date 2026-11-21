import type { Biocode } from './Biocode';

/**
 * TherapistVoiceReference - the voice reference the diarization pass compares
 * every stored segment against: the enrolled therapist's projected biocode
 * and the projection matrix rebuilt from their master key at the speaker
 * embedding dimension. Built once by TherapistEnrollment; the master key
 * never leaves it.
 */
export class TherapistVoiceReference {
    public constructor(
        public readonly therapistUuid: string,
        public readonly biocode: Biocode,
        public readonly projectionMatrix: number[][],
    ) {}
}
