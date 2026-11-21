import { NextTokenScores } from '@/InferenceModel/Asr';

describe(NextTokenScores, () => {
    describe('getNbTokens', () => {
        it('returns the vocabulary size', () => {
            expect(new NextTokenScores(new Float32Array(7)).getNbTokens()).toBe(7);
        });
    });

    it('exposes the raw scores for the rules to scan', () => {
        expect(Array.from(new NextTokenScores(new Float32Array([1, 2, 3])).values)).toEqual([1, 2, 3]);
    });
});
