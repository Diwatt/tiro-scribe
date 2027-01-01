import type { llm } from 'react-native-executorch';

/**
 * TextGenerationSettings - the settings of one local LLM call: the token cap of
 * the call and the sampling the caller measured as grounded. Thinking stays
 * off on every call of the app.
 */
export class TextGenerationSettings {
    public constructor(
        public readonly maxNewTokens: number,
        public readonly temperature: number,
        public readonly topP: number,
        public readonly topK: number,
    ) {}

    /** The configuration ExecuTorch generates with. */
    public getConfig(): llm.LLMGenerationConfig {
        return {
            enableThinking: false,
            maxNewTokens: this.maxNewTokens,
            temperature: this.temperature,
            topK: this.topK,
            topP: this.topP,
        };
    }
}
