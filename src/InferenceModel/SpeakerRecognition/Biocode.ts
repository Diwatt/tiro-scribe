import type { ProjectionMatrix } from '@/Math';
import { VectorMath } from '@/Math/VectorMath';
import type { SpeakerVector } from './SpeakerVector';

/**
 * Biocode - the persistable voice identity: the therapist carries the raw
 * unit-length CAM++ vector, the patient the session centroid rotated by the
 * master-key projection (raw session vectors never persist). Matching runs on
 * the cosine similarity, which the rotation preserves; the comparison
 * threshold lives with the caller that owns the decision (PatientMatcher).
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

    /** Whether this biocode was measured at the embedding dimension of the
     * active speaker model: rows persisted by an earlier model (legacy 128-d
     * projections) answer false and their consumers skip them instead of
     * raising a vector length mismatch mid-pipeline. */
    public isCompatibleWith(embeddingDimensions: number): boolean {
        return this.vector.length === embeddingDimensions;
    }

    public getConfidence(): number {
        return this.confidence;
    }

    /**
     * Cosine similarity to another Biocode.
     * @returns similarity score in [-1, 1] (in practice 0–1 for normalized vectors)
     * @throws VectorLengthMismatchException when the two vectors differ in dimension
     */
    public getSimilarityTo(other: Biocode): number {
        return VectorMath.getCosineOf(this.vector, other.vector);
    }

    public getVector(): number[] {
        return this.vector;
    }
}
