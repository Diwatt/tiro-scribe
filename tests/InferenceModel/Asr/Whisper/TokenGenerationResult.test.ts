import { TokenGenerationProgress, TokenGenerationResult, TokenRuleSetting, WhisperModelSetting } from '@/InferenceModel/Asr';

const makeSettings = (): WhisperModelSetting =>
    new WhisperModelSetting(new TokenRuleSetting(50257, 50364, 50365, 50, [], []), 50258, { fr: 50265 }, 50360);

const makeProgress = (): TokenGenerationProgress => {
    const progress = new TokenGenerationProgress(makeSettings());
    progress.addGeneratedToken(300, -0.5);
    progress.addGeneratedToken(301, -0.25);
    progress.countDecodeStep();

    return progress;
};

describe(TokenGenerationResult, () => {
    it('freezes the token count at the loop break before the pattern is cut', () => {
        const progress = makeProgress();
        progress.markLoopBroken(1000);
        progress.generatedTokens.length = 1;
        progress.tokenLogProbs.length = 1;

        const result = TokenGenerationResult.fromLoopBreak(progress, 12, 34);

        expect(result.generation.nbGeneratedTokens).toBe(2);
        expect(result.tokenIds).toEqual([300]);
        expect(result.isLoopBroken).toBe(true);
        expect(result.generation.isTruncated).toBe(true);
        expect(result.generation.nbLoopBreaks).toBe(1);
        expect(result.generation.loopBreakMs).toBe(1000);
        expect(result.encodeMs).toBe(12);
        expect(result.decodeMs).toBe(34);
    });

    it('falls back to the emitted token count when no loop break was marked', () => {
        const progress = makeProgress();

        const result = TokenGenerationResult.fromLoopBreak(progress, 0, 0);

        expect(result.generation.nbGeneratedTokens).toBe(2);
        expect(result.generation.loopBreakMs).toBeNull();
    });

    it('reports a completed generation under the token cap as not truncated', () => {
        const progress = makeProgress();

        const result = TokenGenerationResult.fromCompletedGeneration(progress, 10, 12, 34);

        expect(result.generation.nbGeneratedTokens).toBe(2);
        expect(result.tokenIds).toEqual([300, 301]);
        expect(result.tokenLogProbs).toEqual([-0.5, -0.25]);
        expect(result.generation.nbDecodeSteps).toBe(1);
        expect(result.generation.isTruncated).toBe(false);
        expect(result.generation.nbLoopBreaks).toBe(0);
        expect(result.generation.loopBreakMs).toBeNull();
        expect(result.isLoopBroken).toBe(false);
        expect(result.encodeMs).toBe(12);
        expect(result.decodeMs).toBe(34);
    });

    it('reports a completed generation at the token cap as truncated', () => {
        const progress = makeProgress();

        const result = TokenGenerationResult.fromCompletedGeneration(progress, 2, 0, 0);

        expect(result.generation.isTruncated).toBe(true);
    });
});
