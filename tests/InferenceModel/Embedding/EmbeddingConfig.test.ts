import { InferenceModelDownloaderException } from '@/Exception';
import { EmbeddingConfig } from '@/InferenceModel/Embedding/EmbeddingConfig';

const VALID_YAML = [
    'embedding_args:',
    '  embedding_dim: 384',
    '  model_name: paraphrase-multilingual-minilm-l12-v2',
    '  model_version: 8da4w',
    "  prompt_prefix: 'query: '",
].join('\n');

describe(EmbeddingConfig, () => {
    it('parses the embedding parameters from the config yaml', () => {
        const config = EmbeddingConfig.fromYamlText(VALID_YAML);

        expect(config.embeddingDim).toBe(384);
        expect(config.modelName).toBe('paraphrase-multilingual-minilm-l12-v2');
        expect(config.modelVersion).toBe('8da4w');
        expect(config.promptPrefix).toBe('query: ');
    });

    it('defaults the prompt prefix to empty when the yaml omits it', () => {
        const yaml = ['embedding_args:', '  embedding_dim: 384', '  model_name: mini', "  model_version: '1'"].join('\n');

        expect(EmbeddingConfig.fromYamlText(yaml).promptPrefix).toBe('');
    });

    it('rejects invalid yaml', () => {
        expect(() => EmbeddingConfig.fromYamlText('embedding_args: [')).toThrow(InferenceModelDownloaderException);
    });

    it('rejects a yaml missing embedding_args', () => {
        expect(() => EmbeddingConfig.fromYamlText('model_args: {}')).toThrow(InferenceModelDownloaderException);
    });

    it('rejects a non-positive dimension', () => {
        const yaml = [
            'embedding_args:',
            '  embedding_dim: 0',
            '  model_name: mini',
            "  model_version: '1'",
        ].join('\n');

        expect(() => EmbeddingConfig.fromYamlText(yaml)).toThrow(InferenceModelDownloaderException);
    });

    it('rejects a model name over the column length', () => {
        const yaml = [
            'embedding_args:',
            '  embedding_dim: 384',
            `  model_name: ${'a'.repeat(65)}`,
            "  model_version: '1'",
        ].join('\n');

        expect(() => EmbeddingConfig.fromYamlText(yaml)).toThrow(InferenceModelDownloaderException);
    });
});
