import type { ChatMessage, ChatPreprocessor } from 'react-native-executorch/llm';
import { LlmChatTemplate } from '@/InferenceModel';

/** A double that mirrors the Gemma 4 rule the production template hides: the
 * `<|think|>` marker is emitted unless thinking is explicitly disabled, so the
 * test proves the option actually reaches the template. */
function makePreprocessor(): ChatPreprocessor & { dispose: jest.Mock; render: jest.Mock } {
    const render = jest.fn((messages: readonly ChatMessage[], options?: { enableThinking?: boolean }) => {
        const system = messages.find((message) => message.role === 'system');
        const user = messages.find((message) => message.role === 'user');
        const think = options?.enableThinking === false ? '' : '<|think|>';
        const systemTurn = system === undefined ? '' : `<|turn>system\n${think}${system.content as string}<turn|>\n`;

        return {
            mediaMap: new Map(),
            text: `${systemTurn}<|turn>user\n${user?.content as string}<turn|>\n<|turn>model\n`,
        };
    });

    return {
        buildPrompt: jest.fn(),
        clear: jest.fn(),
        dispose: jest.fn(),
        process: jest.fn(),
        render: render as jest.Mock,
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
        expect(prompt).toBe('<|turn>user\nbonjour<turn|>\n<|turn>model\n');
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

    it('renders the system turn before the user turn', () => {
        const preprocessor = makePreprocessor();
        const template = new LlmChatTemplate(preprocessor);

        const prompt = template.formatPrompt('tu résumes', 'bonjour', false);

        expect(preprocessor.render).toHaveBeenCalledWith(
            [
                { content: 'tu résumes', role: 'system' },
                { content: 'bonjour', role: 'user' },
            ],
            { addGenPrompt: true, enableThinking: false },
        );
        expect(prompt.startsWith('<|turn>system\n')).toBe(true);
        expect(prompt).toContain('tu résumes');
    });

    it('never emits the thinking marker when thinking is disabled', () => {
        const preprocessor = makePreprocessor();
        const template = new LlmChatTemplate(preprocessor);

        expect(template.formatPrompt('tu résumes', 'bonjour', false)).not.toContain('<|think|>');
        expect(template.formatPrompt('tu résumes', 'bonjour')).toContain('<|think|>');
    });

    it('renders the same prompt for a null system and the user-only call', () => {
        const preprocessor = makePreprocessor();
        const template = new LlmChatTemplate(preprocessor);

        expect(template.formatPrompt(null, 'bonjour', false)).toBe(template.formatUserPrompt('bonjour', false));
    });

    it('disposes the preprocessor', () => {
        const preprocessor = makePreprocessor();
        const template = new LlmChatTemplate(preprocessor);

        template.dispose();

        expect(preprocessor.dispose).toHaveBeenCalledTimes(1);
    });
});
