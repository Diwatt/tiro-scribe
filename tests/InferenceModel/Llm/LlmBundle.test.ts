import { LlmBundle } from '@/InferenceModel';

describe(LlmBundle, () => {
    it('strips the file:// prefix from every load path', () => {
        const bundle = new LlmBundle(
            'file:///Documents/model.pte',
            'file:///Documents/tokenizer.json',
            'file:///Documents/tokenizer_config.json',
        );

        expect(bundle.modelPath).toBe('/Documents/model.pte');
        expect(bundle.tokenizerPath).toBe('/Documents/tokenizer.json');
        expect(bundle.tokenizerConfigPath).toBe('/Documents/tokenizer_config.json');
    });

    it('keeps plain paths untouched', () => {
        const bundle = new LlmBundle('/Documents/model.pte', '/Documents/tokenizer.json', '/Documents/tokenizer_config.json');

        expect(bundle.modelPath).toBe('/Documents/model.pte');
        expect(bundle.tokenizerPath).toBe('/Documents/tokenizer.json');
        expect(bundle.tokenizerConfigPath).toBe('/Documents/tokenizer_config.json');
    });
});
