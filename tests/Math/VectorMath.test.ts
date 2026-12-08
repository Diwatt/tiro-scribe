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

    describe('getSquaredSumOf', () => {
        it('sums the squared components', () => {
            expect(VectorMath.getSquaredSumOf([3, 4])).toBe(25);
        });

        it('answers 0 for an empty vector', () => {
            expect(VectorMath.getSquaredSumOf([])).toBe(0);
        });
    });
});
