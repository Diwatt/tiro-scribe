import type { ChatMessage, ChatPreprocessor } from 'react-native-executorch/llm';

/**
 * LlmChatTemplate - the bundle's chat template wrapped around its preprocessor:
 * it renders one conversation into the exact prompt an instruct model expects,
 * with a system turn when the step needs one. Templates keying their thinking
 * marker on the option only emit it when thinking is enabled.
 */
export class LlmChatTemplate {
    public constructor(private readonly preprocessor: ChatPreprocessor) {}

    public dispose(): void {
        this.preprocessor.dispose();
    }

    public formatPrompt(system: string | null, user: string, enableThinking?: boolean): string {
        const messages: ChatMessage[] = [];
        if (system !== null) {
            messages.push({ content: system, role: 'system' });
        }
        messages.push({ content: user, role: 'user' });

        return this.preprocessor.render(messages, { addGenPrompt: true, enableThinking }).text;
    }

    public formatUserPrompt(message: string, enableThinking?: boolean): string {
        return this.formatPrompt(null, message, enableThinking);
    }
}
