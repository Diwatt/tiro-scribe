import { TokenScores } from '@/InferenceModel/Asr';

describe(TokenScores, () => {
    describe('forbid', () => {
        it('sets the token score to -Infinity', () => {
            const scores = new TokenScores(new Float32Array([1, 2, 3]));

            scores.forbid(1);

            expect(Array.from(scores.values)).toEqual([1, -Infinity, 3]);
        });

        it('ignores a negative token id', () => {
            const scores = new TokenScores(new Float32Array([1, 2]));

            scores.forbid(-1);

            expect(Array.from(scores.values)).toEqual([1, 2]);
        });

        it('ignores a token id beyond the vocabulary', () => {
            const scores = new TokenScores(new Float32Array([1, 2]));

            scores.forbid(2);

            expect(Array.from(scores.values)).toEqual([1, 2]);
        });
    });

    describe('forbidRange', () => {
        it('forbids the ids from the first included to the end excluded', () => {
            const scores = new TokenScores(new Float32Array([1, 2, 3, 4]));

            scores.forbidRange(1, 3);

            expect(Array.from(scores.values)).toEqual([1, -Infinity, -Infinity, 4]);
        });

        it('clamps a range reaching outside the vocabulary', () => {
            const scores = new TokenScores(new Float32Array([1, 2, 3]));

            scores.forbidRange(-5, 50);

            expect(Array.from(scores.values)).toEqual([-Infinity, -Infinity, -Infinity]);
        });
    });

    describe('getNbTokens', () => {
        it('returns the vocabulary size', () => {
            expect(new TokenScores(new Float32Array(7)).getNbTokens()).toBe(7);
        });
    });

    describe('pickBest', () => {
        it('returns the highest-scored token', () => {
            expect(new TokenScores(new Float32Array([0.1, 3, 2])).pickBest()).toBe(1);
        });

        it('keeps the lowest id on a tie', () => {
            expect(new TokenScores(new Float32Array([1, 5, 5])).pickBest()).toBe(1);
        });

        it('skips forbidden tokens', () => {
            const scores = new TokenScores(new Float32Array([1, 5, 2]));
            scores.forbid(1);

            expect(scores.pickBest()).toBe(2);
        });
    });

    describe('logProbabilityOf', () => {
        it('returns the ln softmax probability of the dominant token', () => {
            const scores = new TokenScores(new Float32Array([0, 12, 0]));

            expect(scores.logProbabilityOf(1)).toBeCloseTo(Math.log(1 / (1 + 2 * Math.exp(-12))), 6);
        });

        it('returns the ln softmax probability of a non-dominant token', () => {
            const scores = new TokenScores(new Float32Array([1, 3]));

            expect(scores.logProbabilityOf(0)).toBeCloseTo(Math.log(1 / (Math.exp(2) + 1)), 6);
        });

        it('carries a forbidden token as zero probability', () => {
            const scores = new TokenScores(new Float32Array([5, 5, 0]));
            scores.forbid(1);

            expect(scores.logProbabilityOf(1)).toBe(-Infinity);
            expect(scores.logProbabilityOf(0)).toBeCloseTo(-Math.log(1 + Math.exp(-5)), 6);
        });
    });
});
