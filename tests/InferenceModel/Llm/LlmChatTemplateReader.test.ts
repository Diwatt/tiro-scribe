import { LlmChatTemplate, LlmChatTemplateReader } from '@/InferenceModel';

jest.mock('@/Core/Container', () => ({
    Container: {
        get: jest.fn(() => undefined),
        register: jest.fn(),
    },
}));

jest.mock('react-native-executorch/llm', () => ({
    createChatPreprocessor: jest.fn().mockReturnValue({
        buildPrompt: jest.fn(),
        clear: jest.fn(),
        dispose: jest.fn(),
        process: jest.fn(),
        render: jest.fn(),
    }),
    parseTokenizerConfig: jest.fn().mockReturnValue({
        bosToken: '<bos>',
        chatTemplate: 'template',
        eosToken: '<eos>',
        stopTokens: ['<eos>'],
    }),
}));

const { createChatPreprocessor, parseTokenizerConfig } = jest.requireMock('react-native-executorch/llm') as {
    createChatPreprocessor: jest.Mock;
    parseTokenizerConfig: jest.Mock;
};

describe(LlmChatTemplateReader, () => {
    it('parses the tokenizer config and wraps its preprocessor', async () => {
        const reader = new LlmChatTemplateReader();

        const template = await reader.read('{"chat_template":"template"}');

        expect(parseTokenizerConfig).toHaveBeenCalledWith({ chat_template: 'template' });
        expect(createChatPreprocessor).toHaveBeenCalledWith({
            bosToken: '<bos>',
            chatTemplate: 'template',
            eosToken: '<eos>',
        });
        expect(template).toBeInstanceOf(LlmChatTemplate);
    });

    it('propagates a malformed tokenizer config', async () => {
        parseTokenizerConfig.mockImplementationOnce(() => {
            throw new Error('chat_template is missing');
        });
        const reader = new LlmChatTemplateReader();

        await expect(reader.read('{}')).rejects.toThrow('chat_template is missing');
    });
});
