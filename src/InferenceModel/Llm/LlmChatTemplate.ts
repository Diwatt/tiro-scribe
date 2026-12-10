import type { ChatPreprocessor } from 'react-native-executorch/llm';

/**
 * LlmChatTemplate - the bundle's chat template wrapped around its preprocessor:
 * it renders one user message into the exact prompt an instruct model expects.
 */
export class LlmChatTemplate {
    public constructor(private readonly preprocessor: ChatPreprocessor) {}

    public dispose(): void {
        this.preprocessor.dispose();
    }

    public formatUserPrompt(message: string, enableThinking?: boolean): string {
        return this.preprocessor.render([{ content: message, role: 'user' }], { addGenPrompt: true, enableThinking }).text;
    }
}
