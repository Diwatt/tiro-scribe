import type { ChatMessage, ChatPreprocessor } from 'react-native-executorch/llm';

/**
 * LlmChatTemplate - the bundle's chat template wrapped around its preprocessor:
 * it renders one conversation into the exact prompt an instruct model expects.
 * A step that needs a system instruction (the session summary) renders the
 * system turn before the user turn; the templates that key their thinking
 * marker on the option (`<|think|>` for Gemma 4) only emit it when thinking is
 * enabled.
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
