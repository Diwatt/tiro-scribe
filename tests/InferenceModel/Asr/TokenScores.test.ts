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
});
