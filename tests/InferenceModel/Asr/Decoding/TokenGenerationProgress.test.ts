import { TokenGenerationProgress, TokenRuleSetting, WhisperModelSetting } from '@/InferenceModel/Asr';

const makeSettings = (): WhisperModelSetting =>
    new WhisperModelSetting(new TokenRuleSetting(50257, 50364, 50365, 50, [], []), 50258, { fr: 50265 }, 50360);

describe(TokenGenerationProgress, () => {
    it('records the emitted tokens, their log-probabilities and the last one', () => {
        const progress = new TokenGenerationProgress(makeSettings());

        progress.addGeneratedToken(300, -0.5);
        progress.addGeneratedToken(301, -0.25);

        expect(progress.generatedTokens).toEqual([300, 301]);
        expect(progress.tokenLogProbs).toEqual([-0.5, -0.25]);
        expect(progress.lastToken).toBe(301);
    });

    it('counts the special tokens between sot and the no-timestamps marker included', () => {
        const progress = new TokenGenerationProgress(makeSettings());

        progress.addGeneratedToken(50258, -1);
        progress.addGeneratedToken(50364, -1);
        progress.addGeneratedToken(300, -1);
        progress.addGeneratedToken(50365, -1);

        expect(progress.nbSpecialTokens).toBe(2);
    });

    it('counts the decode steps', () => {
        const progress = new TokenGenerationProgress(makeSettings());

        progress.countDecodeStep();
        progress.countDecodeStep();

        expect(progress.nbDecodeSteps).toBe(2);
    });

    it('marks the loop break at the token count before the pattern is cut', () => {
        const progress = new TokenGenerationProgress(makeSettings());
        progress.addGeneratedToken(300, -1);
        progress.addGeneratedToken(301, -1);

        progress.markLoopBroken(1000);
        // the caller then cuts the repeated pattern from the lists
        progress.generatedTokens.length = 1;

        expect(progress.isLoopBroken).toBe(true);
        expect(progress.loopBreakMs).toBe(1000);
        expect(progress.nbTokensAtLoopBreak).toBe(2);
    });
});
