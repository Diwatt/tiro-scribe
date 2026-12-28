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

    /** The dot product of two same-dimension Float32 vectors (= cosine once L2-normalized).
     * @throws VectorLengthMismatchException when the two vectors differ in dimension
     */
    public static getDotOf(left: Float32Array, right: Float32Array): number {
        if (left.length !== right.length) {
            throw new VectorLengthMismatchException(`Vector length mismatch: ${left.length} vs ${right.length}`);
        }
        let dotProduct = 0;
        for (let dimension = 0; dimension < left.length; dimension += 1) {
            dotProduct += (left[dimension] as number) * (right[dimension] as number);
        }

        return dotProduct;
    }

    /** The squared L2 magnitude of a vector. */
    public static getSquaredSumOf(vector: readonly number[]): number {
        let sum = 0;
        for (const value of vector) {
            sum += value * value;
        }

        return sum;
    }

    /** The weighted mean of two same-dimension vectors, renormalized to unit
     * length: the cumulative patient biocode folds one session at a time. */
    public static getWeightedMeanOf(
        left: readonly number[],
        leftWeight: number,
        right: readonly number[],
        rightWeight: number,
    ): number[] {
        if (left.length !== right.length) {
            throw new VectorLengthMismatchException(`Vector length mismatch: ${left.length} vs ${right.length}`);
        }
        const leftPart = Math.max(leftWeight, 0);
        const rightPart = Math.max(rightWeight, 0);
        const totalWeight = leftPart + rightPart;
        if (totalWeight === 0) {
            return [...left];
        }
        const mean = new Array<number>(left.length);
        let squaredSum = 0;
        for (let dimension = 0; dimension < left.length; dimension += 1) {
            const value = ((left[dimension] as number) * leftPart + (right[dimension] as number) * rightPart) / totalWeight;
            mean[dimension] = value;
            squaredSum += value * value;
        }
        if (squaredSum === 0) {
            return mean;
        }
        const norm = Math.sqrt(squaredSum);

        return mean.map((value) => value / norm);
    }
}
