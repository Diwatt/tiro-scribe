import type { ProjectionMatrix } from '@/Math';
import { VectorMath } from '@/Math';
import { ReferenceDistance } from './ReferenceDistance';
import { TherapistSimilarity } from './TherapistSimilarity';

/**
 * TherapistVoiceReference - the voice reference the diarization pass compares
 * every segment against: the therapist's raw capture(s), one per distance,
 * never averaged, plus the master key rotation that turns a patient centroid
 * into its biocode. The far reference may be absent; the key never leaves here.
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
        const closeSimilarity = VectorMath.getCosine(vector, this.closeVector);
        if (!this.hasFarVector()) {
            return new TherapistSimilarity(closeSimilarity, ReferenceDistance.Close);
        }
        const farSimilarity = VectorMath.getCosine(vector, this.farVector);
        return farSimilarity > closeSimilarity
            ? new TherapistSimilarity(farSimilarity, ReferenceDistance.Far)
            : new TherapistSimilarity(closeSimilarity, ReferenceDistance.Close);
    }
}
