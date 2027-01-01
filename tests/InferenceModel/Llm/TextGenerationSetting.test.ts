import { TextGenerationSetting } from '@/InferenceModel';

describe('TextGenerationSetting', () => {
    it('hands the token cap and the sampling to ExecuTorch with thinking off', () => {
        const settings = new TextGenerationSetting(200, 0.3, 0.95, 64);

        expect(settings.getConfig()).toEqual({
            enableThinking: false,
            maxNewTokens: 200,
            temperature: 0.3,
            topK: 64,
            topP: 0.95,
        });
    });

    it('keeps the values readable for the probe and the tests', () => {
        const settings = new TextGenerationSetting(180, 0.8, 0.9, 40);

        expect(settings.maxNewTokens).toBe(180);
        expect(settings.temperature).toBe(0.8);
        expect(settings.topP).toBe(0.9);
        expect(settings.topK).toBe(40);
    });
});
