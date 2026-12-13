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

const rolesOf = (files: readonly InferenceModelFile[]): Array<string | undefined> =>
    files.map((file) => file.role);

describe('/inference-models catalogue', () => {
    it('serves the four historical capabilities next to the llm one', () => {
        expect(CATALOGUE.map((entry) => entry.capability)).toEqual([
            'speaker_id',
            'vad',
            'asr',
            'pitch',
            'llm',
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

    it('gates the llm variant on four gigabytes of disk and five gigabytes of memory', () => {
        expect(findVariant('llm').requirements).toEqual({
            'Paths.availableDiskSpace': '>=4000000000',
            'Device.totalMemory': '>=5000000000',
        });
    });

    it('lists the model and its two tokenizer files with their exact hashes and sizes', () => {
        const files = findVariant('llm').files;

        expect(rolesOf(files)).toEqual(['model', 'tokenizer', 'tokenizer_config']);
        expect(files).toEqual([
            {
                url: 'https://huggingface.co/Diwatt/tiro-scribe-models/resolve/main/llm/gemma-4-e2b/8da4w/model.pte?download=true',
                hash: 'd11e8587cd20015e01aed66c0880e3a2cefd464073a2f80b74a666246ab71cc7',
                sizeBytes: 3215277312,
                role: 'model',
            },
            {
                url: 'https://huggingface.co/Diwatt/tiro-scribe-models/resolve/main/llm/gemma-4-e2b/8da4w/tokenizer.json?download=true',
                hash: '23f2c12a98a259a87ba6b24df2750aa238f8f688935a9a89e1ce1e86ef7f095a',
                sizeBytes: 32169868,
                role: 'tokenizer',
            },
            {
                url: 'https://huggingface.co/Diwatt/tiro-scribe-models/resolve/main/llm/gemma-4-e2b/8da4w/tokenizer_config.json?download=true',
                hash: '728f10e49dc4571c7679124165390d546d8930be3b9042a7a4e2fcefc45650b2',
                sizeBytes: 22312,
                role: 'tokenizer_config',
            },
        ]);
    });
});
