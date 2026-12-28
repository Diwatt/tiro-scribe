import { EmbeddingBundle } from '@/InferenceModel/Embedding/Value/EmbeddingBundle';
import { TextEmbedderLoader } from '@/InferenceModel/Embedding/TextEmbedderLoader';

jest.mock('@/Core/Container', () => ({
    Container: {
        get: jest.fn(() => undefined),
        register: jest.fn(),
    },
}));

const mockCreateTextEmbedder = jest.fn();

jest.mock('react-native-executorch', () => ({
    createTextEmbedder: (...args: unknown[]) => mockCreateTextEmbedder(...args),
}));

describe(TextEmbedderLoader, () => {
    beforeEach(() => {
        mockCreateTextEmbedder.mockReset();
    });

    it('creates the embedder with the two paths and no prompt when the bundle has none', async () => {
        const embedder = { dispose: jest.fn(), embed: jest.fn() };
        mockCreateTextEmbedder.mockReturnValue(embedder);
        const loader = new TextEmbedderLoader();

        const result = await loader.load(new EmbeddingBundle('/models/encoder.pte', '/models/tokenizer.json', ''));

        expect(mockCreateTextEmbedder).toHaveBeenCalledWith({
            modelPath: '/models/encoder.pte',
            tokenizerPath: '/models/tokenizer.json',
        });
        expect(result).toBe(embedder);
    });

    it('passes the default prompt when the bundle carries one', async () => {
        mockCreateTextEmbedder.mockReturnValue({ dispose: jest.fn(), embed: jest.fn() });
        const loader = new TextEmbedderLoader();

        await loader.load(new EmbeddingBundle('/models/encoder.pte', '/models/tokenizer.json', 'query: '));

        expect(mockCreateTextEmbedder).toHaveBeenCalledWith({
            modelPath: '/models/encoder.pte',
            tokenizerPath: '/models/tokenizer.json',
            defaultPrompt: 'query: ',
        });
    });

    it('propagates a native load failure', async () => {
        mockCreateTextEmbedder.mockImplementation(() => {
            throw new Error('unsupported schema');
        });
        const loader = new TextEmbedderLoader();

        await expect(loader.load(new EmbeddingBundle('/models/encoder.pte', '/models/tokenizer.json', ''))).rejects.toThrow(
            'unsupported schema',
        );
    });
});
