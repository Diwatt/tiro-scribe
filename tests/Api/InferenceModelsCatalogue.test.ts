import type { InferenceModel, InferenceModelFile, InferenceModelVariant } from '@/Api';
import mockCatalogue from '@/Api/mocks/inference-models.json';

type CatalogueVariant = InferenceModelVariant & { requirements?: Record<string, string> };

const CATALOGUE = mockCatalogue as unknown as InferenceModel[];

const findVariant = (capability: string): CatalogueVariant => {
    const entry = CATALOGUE.find((candidate) => candidate.capability === capability);
    if (entry == null || entry.variants.length === 0) {
        throw new Error(`missing capability ${capability} in the inference-models catalogue`);
    }

    return entry.variants[0] as CatalogueVariant;
};

const findVariantById = (capability: string, variantId: string): CatalogueVariant => {
    const entry = CATALOGUE.find((candidate) => candidate.capability === capability);
    const variant = entry?.variants.find((candidate) => candidate.id === variantId) as CatalogueVariant | undefined;
    if (variant == null) {
        throw new Error(`missing variant ${variantId} for capability ${capability}`);
    }

    return variant;
};

const rolesOf = (files: readonly InferenceModelFile[]): Array<string | undefined> =>
    files.map((file) => file.role);

describe('/inference-models catalogue', () => {
    it('serves the four historical capabilities next to the llm and embedding ones', () => {
        expect(CATALOGUE.map((entry) => entry.capability)).toEqual([
            'speaker_id',
            'vad',
            'asr',
            'pitch',
            'llm',
            'embedding',
        ]);
    });

    it('exposes the multilingual MiniLM embedding variant with its exact hashes and sizes', () => {
        const variant = findVariant('embedding');

        expect(variant).toMatchObject({
            language: 'multilingual',
            isDefault: true,
            id: 'paraphrase-multilingual-minilm-l12-v2',
            version: '8da4w',
            minAppVersion: '0.0.0',
        });
        expect(rolesOf(variant.files)).toEqual(['encoder', 'tokenizer', 'config']);
        expect(variant.files).toEqual([
            {
                url: 'https://models.example.invalid/embedding/paraphrase-multilingual-minilm-l12-v2/encoder.pte?download=true',
                hash: '84df2d9c91211d3b0ff87731bbda7a5f84380c01fa388256b37363e99d4ea3fd',
                sizeBytes: 109659392,
                role: 'encoder',
            },
            {
                url: 'https://models.example.invalid/embedding/paraphrase-multilingual-minilm-l12-v2/tokenizer.json?download=true',
                hash: 'cad551d5600a84242d0973327029452a1e3672ba6313c2a3c3d69c4310e12719',
                sizeBytes: 17082987,
                role: 'tokenizer',
            },
            {
                url: 'https://models.example.invalid/embedding/paraphrase-multilingual-minilm-l12-v2/config.yaml?download=true',
                hash: 'd2b7b97c3f9b5ee1b7fa9c6c88318a095b7d1a3a9837100eed628f4ef82c93b2',
                sizeBytes: 132,
                role: 'config',
            },
        ]);
    });

    it('exposes the Gemma 4 E2B 8da4w variant as the default multilingual one', () => {
        const variant = findVariant('llm');

        expect(variant).toMatchObject({
            language: 'multilingual',
            isDefault: true,
            id: 'gemma-4-e2b',
            version: '8da4w',
            minAppVersion: '0.0.0',
        });
    });

    it('exposes the 250-frame CAM++ variant with its exact hash and size', () => {
        const variant = findVariant('speaker_id');

        expect(variant).toMatchObject({
            language: 'multilingual',
            isDefault: true,
            id: 'voxceleb-campp-250f-pte',
            version: '1.0.0',
            minAppVersion: '0.0.0',
        });
        expect(variant.files).toEqual([
            {
                url: 'https://models.example.invalid/speaker_id/campp-250f/encoder.pte?download=true',
                hash: '1857e4b7bec2b8da503690317250572b948144c70c121e116ee598ea5404ed1e',
                sizeBytes: 29190784,
                role: 'encoder',
            },
            {
                url: 'https://models.example.invalid/speaker_id/campp-250f/config.yaml?download=true',
                hash: '2001f5334a8737b558a0fe6a23c30a92f244461512bf60896d3269d2fcc27821',
                sizeBytes: 1569,
                role: 'config',
            },
        ]);
    });

    it('exposes the Silero VAD v6.3 variant with its exact hash and size', () => {
        const variant = findVariant('vad');

        expect(variant).toMatchObject({
            language: 'multilingual',
            isDefault: true,
            id: 'silero-vad-v6.3',
            version: '1.0.0',
            minAppVersion: '0.0.0',
        });
        expect(variant.files).toEqual([
            {
                url: 'https://models.example.invalid/vad/silero-v6.3/encoder.pte?download=true',
                hash: '2a338eb9ed7976b1b62d873db721633bd240a4f06069424adc02115a0a0bf9f1',
                sizeBytes: 1257988,
                role: 'encoder',
            },
            {
                url: 'https://models.example.invalid/vad/silero-v6.3/config.yaml?download=true',
                hash: 'ac70ee38485b88c6d97f9facb3640b0da2c6b26485b229ee6ac12f8af5497de8',
                sizeBytes: 94,
                role: 'config',
            },
        ]);
    });

    it('gates the llm variant on four gigabytes of disk and five gigabytes of memory', () => {
        expect(findVariant('llm').requirements).toEqual({
            'Paths.availableDiskSpace': '>=4000000000',
            'Device.totalMemory': '>=5000000000',
        });
    });

    it('exposes the Parakeet-ultra int8 variant as the non-default second ASR variant', () => {
        const entry = CATALOGUE.find((candidate) => candidate.capability === 'asr');

        expect(entry?.variants.map((variant) => variant.id)).toEqual([
            'asr-whisper-large-v3-turbo-int8',
            'asr-parakeet-ultra-int8',
        ]);
        expect(findVariantById('asr', 'asr-parakeet-ultra-int8')).toMatchObject({
            language: 'fr',
            isDefault: false,
            id: 'asr-parakeet-ultra-int8',
            version: '8da8w',
            minAppVersion: '0.0.0',
        });
        expect(findVariantById('asr', 'asr-parakeet-ultra-int8').requirements).toEqual({
            'Paths.availableDiskSpace': '>=2200000000',
        });
    });

    it('lists the Parakeet programs and assets with their exact hashes and sizes', () => {
        const files = findVariantById('asr', 'asr-parakeet-ultra-int8').files;

        expect(rolesOf(files)).toEqual(['encoder', 'decoder', 'joint', 'tokenizer', 'generation_config']);
        expect(files).toEqual([
            {
                url: 'https://models.example.invalid/asr/parakeet-ultra-int8/encoder.pte?download=true',
                hash: '8c5248a01ff19250606ee4acf968b2e215bdd45059cbf7e77df3d4f04e775c66',
                sizeBytes: 840211712,
                role: 'encoder',
            },
            {
                url: 'https://models.example.invalid/asr/parakeet-ultra-int8/decoder.pte?download=true',
                hash: '4c6c848faf392b134baa55607ed9e29fb2d01bb2d59c8713e1a87c6d39ba20c4',
                sizeBytes: 48887168,
                role: 'decoder',
            },
            {
                url: 'https://models.example.invalid/asr/parakeet-ultra-int8/joint.pte?download=true',
                hash: '9549bafe369737c6a7b003dbbdf3e2c4858056fa0c0b3a28ac877bf08202c46c',
                sizeBytes: 21022104,
                role: 'joint',
            },
            {
                url: 'https://models.example.invalid/asr/parakeet-ultra-int8/tokenizer.json?download=true',
                hash: 'bd321b096832a3f270bd3b2a88823957920f1a5c5ada71114a26ea729d0cbe91',
                sizeBytes: 1159960,
                role: 'tokenizer',
            },
            {
                url: 'https://models.example.invalid/asr/parakeet-ultra-int8/generation_config.json?download=true',
                hash: '15b09ede9a270deeb5798189e30baf996ca65a61e40930cfa909f11c15c53ba9',
                sizeBytes: 546,
                role: 'generation_config',
            },
        ]);
    });

    it('lists the model and its two tokenizer files with their exact hashes and sizes', () => {
        const files = findVariant('llm').files;

        expect(rolesOf(files)).toEqual(['model', 'tokenizer', 'tokenizer_config']);
        expect(files).toEqual([
            {
                url: 'https://models.example.invalid/llm/gemma-4-e2b/8da4w/model.pte?download=true',
                hash: 'd11e8587cd20015e01aed66c0880e3a2cefd464073a2f80b74a666246ab71cc7',
                sizeBytes: 3215277312,
                role: 'model',
            },
            {
                url: 'https://models.example.invalid/llm/gemma-4-e2b/8da4w/tokenizer.json?download=true',
                hash: '23f2c12a98a259a87ba6b24df2750aa238f8f688935a9a89e1ce1e86ef7f095a',
                sizeBytes: 32169868,
                role: 'tokenizer',
            },
            {
                url: 'https://models.example.invalid/llm/gemma-4-e2b/8da4w/tokenizer_config.json?download=true',
                hash: '728f10e49dc4571c7679124165390d546d8930be3b9042a7a4e2fcefc45650b2',
                sizeBytes: 22312,
                role: 'tokenizer_config',
            },
        ]);
    });
});
