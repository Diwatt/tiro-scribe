import type { ProjectionMatrix } from '@/Math';
import { VectorMath } from '@/Math';
import { ReferenceDistance } from './ReferenceDistance';
import { TherapistSimilarity } from './TherapistSimilarity';

/**
 * TherapistVoiceReference - the voice reference the diarization pass compares
 * every segment against: the enrolled therapist's raw capture(s) at the two
 * distances (close ~30 cm, far ~2 m across the room - one reference each,
 * never averaged) and the master key rotation that turns a session's patient
 * centroid into its persistable biocode. Built once by TherapistVoiceReferenceLoader;
 * the master key never leaves it. The far reference may be absent (legacy
 * single capture): the close one carries the naming alone.
 */
export class TherapistVoiceReference {
    public constructor(
        public readonly therapistUuid: string,
        public readonly closeVector: number[],
        public readonly farVector: number[],
        public readonly patientRotation: ProjectionMatrix,
    ) {}

    public hasFarVector(): boolean {
        return this.farVector.length > 0;
    }

    /** The best raw-space cosine of the vector against the therapist
     * references, with the reference that won it. */
    public similarityTo(vector: readonly number[]): TherapistSimilarity {
        const closeSimilarity = VectorMath.getCosineOf(vector, this.closeVector);
        if (!this.hasFarVector()) {
            return new TherapistSimilarity(closeSimilarity, ReferenceDistance.Close);
        }
        const farSimilarity = VectorMath.getCosineOf(vector, this.farVector);
        return farSimilarity > closeSimilarity
            ? new TherapistSimilarity(farSimilarity, ReferenceDistance.Far)
            : new TherapistSimilarity(closeSimilarity, ReferenceDistance.Close);
    }
}
