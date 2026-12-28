import type { TranscriptChunk } from '@/Entity/TranscriptChunk';
import { VectorMath } from '@/Math';

/**
 * ChunkVector - one transcript chunk with its decoded float32 embedding.
 * The vector is L2-normalized, so its dot product with a query vector is the
 * cosine similarity.
 */
export class ChunkVector {
    public constructor(
        public readonly chunk: TranscriptChunk,
        public readonly vector: Float32Array,
    ) {}

    public getSimilarityTo(queryVector: Float32Array): number {
        return VectorMath.getDotOf(queryVector, this.vector);
    }
}
