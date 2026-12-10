import { LlmBundle, LlmRunnerLoader } from '@/InferenceModel';

jest.mock('@/Core/Container', () => ({
    Container: {
        get: jest.fn(() => undefined),
        register: jest.fn(),
    },
}));

jest.mock('react-native-executorch', () => ({
    llm: { createLLMRunner: jest.fn().mockResolvedValue({ modelPath: '/Documents/model.pte' }) },
}));

const executorchModule = jest.requireMock('react-native-executorch') as { llm: { createLLMRunner: jest.Mock } };

describe(LlmRunnerLoader, () => {
    it('loads the native runner with the bundle paths', async () => {
        const loader = new LlmRunnerLoader();
        const bundle = new LlmBundle('/Documents/model.pte', '/Documents/tokenizer.json', '/Documents/tokenizer_config.json');

        const runner = (await loader.load(bundle)) as unknown as { modelPath: string };

        expect(executorchModule.llm.createLLMRunner).toHaveBeenCalledWith(
            '/Documents/model.pte',
            '/Documents/tokenizer.json',
        );
        expect(runner.modelPath).toBe('/Documents/model.pte');
    });

    it('propagates a native load failure', async () => {
        executorchModule.llm.createLLMRunner.mockRejectedValueOnce(new Error('unsupported schema'));
        const loader = new LlmRunnerLoader();

        await expect(loader.load(new LlmBundle('/m.pte', '/t.json', '/tc.json'))).rejects.toThrow('unsupported schema');
    });
});
