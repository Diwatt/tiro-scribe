import { VectorLengthMismatchException } from '@/Exception';
import { VectorMath } from '@/Math';

describe('VectorMath', () => {
    describe('getCosineOf', () => {
        it('answers 1 for identical unit vectors', () => {
            expect(VectorMath.getCosineOf([1, 0, 0], [1, 0, 0])).toBeCloseTo(1, 10);
        });

        it('answers 1 for the same direction at different scales (scale invariance)', () => {
            expect(VectorMath.getCosineOf([2, 0, 0], [5, 0, 0])).toBeCloseTo(1, 10);
        });

        it('answers 0 for orthogonal vectors', () => {
            expect(VectorMath.getCosineOf([1, 0], [0, 1])).toBeCloseTo(0, 10);
        });

        it('answers -1 for opposite vectors', () => {
            expect(VectorMath.getCosineOf([1, 0], [-1, 0])).toBeCloseTo(-1, 10);
        });

        it('answers 0 when either vector is the zero vector', () => {
            expect(VectorMath.getCosineOf([0, 0], [1, 0])).toBe(0);
            expect(VectorMath.getCosineOf([1, 0], [0, 0])).toBe(0);
        });

        it('throws VectorLengthMismatchException on differing dimensions', () => {
            expect(() => VectorMath.getCosineOf([1, 0, 0], [1, 0])).toThrow(VectorLengthMismatchException);
        });
    });

    describe('getDotOf', () => {
        it('sums the products of the matching dimensions', () => {
            expect(VectorMath.getDotOf(Float32Array.of(1, 2, 3), Float32Array.of(4, 5, 6))).toBe(32);
        });

        it('answers the cosine similarity of two L2-normalized vectors', () => {
            const left = Float32Array.of(Math.SQRT1_2, Math.SQRT1_2);
            const right = Float32Array.of(Math.SQRT1_2, -Math.SQRT1_2);

            expect(VectorMath.getDotOf(left, right)).toBeCloseTo(0, 6);
        });

        it('answers 0 for empty vectors', () => {
            expect(VectorMath.getDotOf(new Float32Array(0), new Float32Array(0))).toBe(0);
        });

        it('throws VectorLengthMismatchException on differing dimensions', () => {
            expect(() => VectorMath.getDotOf(Float32Array.of(1, 0), Float32Array.of(1, 0, 0))).toThrow(
                VectorLengthMismatchException,
            );
        });
    });

    describe('getSquaredSumOf', () => {
        it('sums the squared components', () => {
            expect(VectorMath.getSquaredSumOf([3, 4])).toBe(25);
        });

        it('answers 0 for an empty vector', () => {
            expect(VectorMath.getSquaredSumOf([])).toBe(0);
        });
    });


    describe('getWeightedMeanOf', () => {
        it('answers the normalized equal-weight mean', () => {
            const mean = VectorMath.getWeightedMeanOf([1, 0], 1, [0, 1], 1);

            expect(mean[0]).toBeCloseTo(Math.SQRT1_2, 6);
            expect(mean[1]).toBeCloseTo(Math.SQRT1_2, 6);
        });

        it('weights the two vectors according to their weights', () => {
            const mean = VectorMath.getWeightedMeanOf([1, 0], 3, [0, 1], 1);

            expect(mean[0]).toBeCloseTo(0.948683, 5);
            expect(mean[1]).toBeCloseTo(0.316228, 5);
        });

        it('answers the left vector when both weights are zero', () => {
            expect(VectorMath.getWeightedMeanOf([0.6, 0.8], 0, [0, 1], 0)).toEqual([0.6, 0.8]);
        });

        it('throws VectorLengthMismatchException on differing dimensions', () => {
            expect(() => VectorMath.getWeightedMeanOf([1, 0], 1, [1, 0, 0], 1)).toThrow(VectorLengthMismatchException);
        });
    });
});
