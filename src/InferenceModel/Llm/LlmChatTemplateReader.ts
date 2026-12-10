import { Container } from '@/Core/Container';
import { LlmChatTemplate } from './LlmChatTemplate';

/**
 * LlmChatTemplateReader - reads a `tokenizer_config.json` payload and builds the
 * template renderer it declares. The native preprocessor is imported lazily so
 * a test graph never loads the module.
 */
export class LlmChatTemplateReader {
    public async read(tokenizerConfigText: string): Promise<LlmChatTemplate> {
        const { createChatPreprocessor, parseTokenizerConfig } = await import('react-native-executorch/llm');
        const config = parseTokenizerConfig(JSON.parse(tokenizerConfigText));

        return new LlmChatTemplate(
            createChatPreprocessor({
                bosToken: config.bosToken,
                chatTemplate: config.chatTemplate,
                eosToken: config.eosToken,
            }),
        );
    }
}

Container.register(LlmChatTemplateReader, () => new LlmChatTemplateReader());
