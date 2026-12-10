import type { ChatPreprocessor } from 'react-native-executorch/llm';
import { LlmChatTemplate } from '@/InferenceModel';

function makePreprocessor(): ChatPreprocessor & { dispose: jest.Mock; render: jest.Mock } {
    return {
        buildPrompt: jest.fn(),
        clear: jest.fn(),
        dispose: jest.fn(),
        process: jest.fn(),
        render: jest.fn().mockReturnValue({ mediaMap: new Map(), text: '<user>bonjour</user><assistant>' }),
    };
}

describe(LlmChatTemplate, () => {
    it('renders the user message with the generation prompt', () => {
        const preprocessor = makePreprocessor();
        const template = new LlmChatTemplate(preprocessor);

        const prompt = template.formatUserPrompt('bonjour');

        expect(preprocessor.render).toHaveBeenCalledWith([{ content: 'bonjour', role: 'user' }], {
            addGenPrompt: true,
            enableThinking: undefined,
        });
        expect(prompt).toBe('<user>bonjour</user><assistant>');
    });

    it('forwards the thinking preference to the template', () => {
        const preprocessor = makePreprocessor();
        const template = new LlmChatTemplate(preprocessor);

        template.formatUserPrompt('bonjour', false);

        expect(preprocessor.render).toHaveBeenCalledWith([{ content: 'bonjour', role: 'user' }], {
            addGenPrompt: true,
            enableThinking: false,
        });
    });

    it('disposes the preprocessor', () => {
        const preprocessor = makePreprocessor();
        const template = new LlmChatTemplate(preprocessor);

        template.dispose();

        expect(preprocessor.dispose).toHaveBeenCalledTimes(1);
    });
});
