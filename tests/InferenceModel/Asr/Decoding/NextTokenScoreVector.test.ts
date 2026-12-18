import { NextTokenScoreVector } from '@/InferenceModel/Asr';

describe(NextTokenScoreVector, () => {
    describe('getNbTokens', () => {
        it('returns the vocabulary size', () => {
            expect(new NextTokenScoreVector(new Float32Array(7)).getNbTokens()).toBe(7);
        });
    });

    it('exposes the raw scores for the rules to scan', () => {
        expect(Array.from(new NextTokenScoreVector(new Float32Array([1, 2, 3])).values)).toEqual([1, 2, 3]);
    });
});
