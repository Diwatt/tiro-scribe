import { LlmModel } from '@/InferenceModel/Llm/LlmModel';
import type { LlmRunner } from '@/InferenceModel/Llm/LlmRunner';

const modelOf = (runner: LlmRunner): LlmModel =>
    new LlmModel({} as never, {} as never, runner, {} as never);

describe(LlmModel, () => {
    it('answers the catalogue capability the registry resolves', () => {
        expect(LlmModel.CAPABILITY).toBe('llm');
    });

    it('hands the reserved runner to the step', () => {
        const runner = { isLoaded: () => false } as unknown as LlmRunner;

        expect(modelOf(runner).getRunner()).toBe(runner);
    });
});
