import type { ProjectionMatrix } from '@/Math';
import { VectorMath } from '@/Math/VectorMath';
import type { SpeakerVector } from './SpeakerVector';

/**
 * Biocode - the persistable voice identity: the therapist carries the raw
 * unit-length CAM++ vector, the patient the session centroid rotated by the
 * master-key projection. Matching runs on the cosine similarity the rotation
 * preserves; the threshold lives with the caller that owns the decision.
 */
export class Biocode {
    /** The therapist's identity: the raw unit-length embedding, copied out of
     * the extraction result (the biocode owns its vector). */
    public static of(speakerVector: SpeakerVector): Biocode {
        return new Biocode([...speakerVector.vector], speakerVector.confidence);
    }

    /** The patient's identity: the session centroid rotated by the master-key
     * projection (annulled biometry - without the matrix the biocode is not
     * re-identifiable). */
    public static forPatient(
        centroidVector: readonly number[],
        rotation: ProjectionMatrix,
        confidence: number,
    ): Biocode {
        return new Biocode(rotation.rotate(centroidVector), confidence);
    }

    public constructor(
        private readonly vector: number[],
        private readonly confidence: number,
    ) {}

    /** Whether this biocode has the embedding dimension of the active speaker
     * model: legacy rows answer false so their consumers skip them. */
    public isCompatibleWith(embeddingDimensions: number): boolean {
        return this.vector.length === embeddingDimensions;
    }

    public getConfidence(): number {
        return this.confidence;
    }

    /** Cosine similarity to another Biocode in [-1, 1]; throws
     * VectorLengthMismatchException when the two vectors differ in dimension. */
    public getSimilarityTo(other: Biocode): number {
        return VectorMath.getCosine(this.vector, other.vector);
    }

    public getVector(): number[] {
        return this.vector;
    }
}
