import { InvalidDimensionException } from '../Exception';

/**
 * ProjectionMatrix - the therapist's secret-derived orthogonal rotation of the
 * CAM++ space, built from a Walsh-Hadamard transform with projection-key signs.
 * The rotation is exact by construction (sign flips folded into the transform
 * scaled by 1/sqrt(dimension)): dot products and cosines are preserved up to
 * float32 rounding, so a patient biocode keeps the raw embedding's matching
 * margins across sessions while the raw session vectors are never persisted.
 */
export class ProjectionMatrix {
    public readonly dimension: number;

    public constructor(private readonly signs: Float32Array) {
        if (!signs || signs.length === 0) {
            throw new InvalidDimensionException('Projection signs cannot be empty');
        }
        if (!ProjectionMatrix.isPowerOfTwo(signs.length)) {
            throw new InvalidDimensionException(`Projection dimension must be a power of two, got ${signs.length}`);
        }
        this.dimension = signs.length;
    }

    public static isPowerOfTwo(dimension: number): boolean {
        return Number.isInteger(dimension) && dimension > 0 && (dimension & (dimension - 1)) === 0;
    }

    /**
     * Rotates a unit-length vector of the embedding space into the biocode
     * space: per-dimension sign flip, Walsh-Hadamard transform, 1/sqrt
     * scaling, then an L2 renormalisation absorbing the float32 rounding of
     * the transform. The answer is always unit-length.
     */
    public rotate(vector: readonly number[]): number[] {
        if (vector.length !== this.dimension) {
            throw new InvalidDimensionException(
                `Vector dimension ${vector.length} does not match projection dimension ${this.dimension}`,
            );
        }

        const forward = new Float32Array(this.dimension);
        for (let index = 0; index < this.dimension; index += 1) {
            forward[index] = this.signs[index] * vector[index];
        }
        const transformed = ProjectionMatrix.transform(forward, new Float32Array(this.dimension));
        const scaling = 1 / Math.sqrt(this.dimension);

        return ProjectionMatrix.renormalized(Array.from(transformed, (value) => value * scaling));
    }

    /** In-place butterfly passes over alternating buffers: a pass must never
     * overwrite the values it still reads (a single-buffer variant computes a
     * scrambled transform, not the Hadamard one). */
    private static transform(forward: Float32Array, backward: Float32Array): Float32Array {
        let source = forward;
        let target = backward;
        for (let half = 1; half < source.length; half *= 2) {
            for (let block = 0; block < source.length; block += half * 2) {
                for (let index = block; index < block + half; index += 1) {
                    target[index] = source[index] + source[index + half];
                    target[index + half] = source[index] - source[index + half];
                }
            }
            const swap = source;
            source = target;
            target = swap;
        }

        return source;
    }

    private static renormalized(vector: number[]): number[] {
        let sumSquares = 0;
        for (const value of vector) {
            sumSquares += value * value;
        }
        const norm = Math.sqrt(sumSquares);
        if (norm === 0) {
            return vector;
        }

        return vector.map((value) => value / norm);
    }
}
