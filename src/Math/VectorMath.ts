import { VectorLengthMismatchException } from '@/Exception';

/**
 * VectorMath - the shared linear algebra over plain number vectors: the
 * scale-invariant cosine and the squared L2 magnitude, the one home every
 * consumer (Biocode matching, diarization naming, calibration harness)
 * reads instead of re-implementing the loops.
 */
export class VectorMath {
    /** The scale-invariant cosine of two vectors: 1 for the same direction,
     * 0 when either vector is the zero vector.
     * @throws VectorLengthMismatchException when the two vectors differ in dimension
     */
    public static getCosineOf(left: readonly number[], right: readonly number[]): number {
        if (left.length !== right.length) {
            throw new VectorLengthMismatchException(`Vector length mismatch: ${left.length} vs ${right.length}`);
        }

        let dotProduct = 0;
        let leftSquaredNorm = 0;
        let rightSquaredNorm = 0;
        for (let dimension = 0; dimension < left.length; dimension += 1) {
            dotProduct += left[dimension] * right[dimension];
            leftSquaredNorm += left[dimension] * left[dimension];
            rightSquaredNorm += right[dimension] * right[dimension];
        }
        if (leftSquaredNorm === 0 || rightSquaredNorm === 0) {
            return 0;
        }

        return dotProduct / Math.sqrt(leftSquaredNorm * rightSquaredNorm);
    }

    /** The squared L2 magnitude of a vector. */
    public static getSquaredSumOf(vector: readonly number[]): number {
        let sum = 0;
        for (const value of vector) {
            sum += value * value;
        }

        return sum;
    }
}
