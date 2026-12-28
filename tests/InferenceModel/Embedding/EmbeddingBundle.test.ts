import { EmbeddingBundle } from '@/InferenceModel/Embedding/Value/EmbeddingBundle';

describe(EmbeddingBundle, () => {
    it('strips the file uri prefix from both load paths', () => {
        const bundle = new EmbeddingBundle('file:///models/encoder.pte', 'file:///models/tokenizer.json', '');

        expect(bundle.modelPath).toBe('/models/encoder.pte');
        expect(bundle.tokenizerPath).toBe('/models/tokenizer.json');
    });

    it('keeps plain paths untouched', () => {
        const bundle = new EmbeddingBundle('/models/encoder.pte', '/models/tokenizer.json', '');

        expect(bundle.modelPath).toBe('/models/encoder.pte');
        expect(bundle.tokenizerPath).toBe('/models/tokenizer.json');
    });

    it('drops the default prompt when the prefix is empty', () => {
        expect(new EmbeddingBundle('/models/encoder.pte', '/models/tokenizer.json', '').defaultPrompt).toBeUndefined();
    });

    it('keeps a non-empty prompt prefix as the default prompt', () => {
        expect(new EmbeddingBundle('/models/encoder.pte', '/models/tokenizer.json', 'query: ').defaultPrompt).toBe('query: ');
    });
});
