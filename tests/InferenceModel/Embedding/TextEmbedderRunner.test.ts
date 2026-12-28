import type { AppLogger } from '@/Core/AppLogger';
import { EmbeddingException, VectorLengthMismatchException } from '@/Exception';
import { TextEmbedderRunner } from '@/InferenceModel/Embedding/TextEmbedderRunner';
import type { TextEmbedderLoader } from '@/InferenceModel/Embedding/TextEmbedderLoader';
import { EmbeddingBundle } from '@/InferenceModel/Embedding/Value/EmbeddingBundle';

jest.mock('@/Core/Container', () => ({
    Container: {
        get: jest.fn(() => undefined),
        register: jest.fn(),
    },
}));

const BUNDLE = new EmbeddingBundle('/models/encoder.pte', '/models/tokenizer.json', '');
const DIMENSION = 4;
const UNIT_VECTOR = Float32Array.of(0.5, 0.5, 0.5, 0.5);

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const makeEmbedder = () => ({
    dispose: jest.fn(),
    embed: jest.fn(async (_text: string) => UNIT_VECTOR),
});

const makeRunner = (embedder = makeEmbedder()) => {
    const loader = { load: jest.fn(async () => embedder) };

    return {
        embedder,
        loader,
        runner: new TextEmbedderRunner(loader as unknown as TextEmbedderLoader, makeLogger()),
    };
};

describe(TextEmbedderRunner, () => {
    it('loads the bundle through the loader and records the load time', async () => {
        const { loader, runner } = makeRunner();

        await runner.load(BUNDLE, DIMENSION);

        expect(loader.load).toHaveBeenCalledWith(BUNDLE);
        expect(runner.isLoaded()).toBe(true);
        expect(runner.getLoadMs()).toBeGreaterThanOrEqual(0);
    });

    it('is not loaded before any load', () => {
        expect(makeRunner().runner.isLoaded()).toBe(false);
    });

    it('refuses a second load until the runner is disposed', async () => {
        const { runner } = makeRunner();
        await runner.load(BUNDLE, DIMENSION);

        await expect(runner.load(BUNDLE, DIMENSION)).rejects.toBeInstanceOf(EmbeddingException);
    });

    it('rejects a zero or non-integer dimension', async () => {
        const zeroRunner = makeRunner().runner;
        const fractionalRunner = makeRunner().runner;

        await expect(zeroRunner.load(BUNDLE, 0)).rejects.toBeInstanceOf(EmbeddingException);
        await expect(fractionalRunner.load(BUNDLE, 1.5)).rejects.toBeInstanceOf(EmbeddingException);
    });

    it('wraps a load failure in an EmbeddingException and stays unloaded', async () => {
        const { loader, runner } = makeRunner();
        loader.load.mockRejectedValue(new Error('unsupported schema'));

        await expect(runner.load(BUNDLE, DIMENSION)).rejects.toBeInstanceOf(EmbeddingException);
        expect(runner.isLoaded()).toBe(false);
    });

    it('wraps a non-Error load failure', async () => {
        const { loader, runner } = makeRunner();
        loader.load.mockRejectedValue('boom');

        await expect(runner.load(BUNDLE, DIMENSION)).rejects.toThrow('boom');
    });

    it('refuses to embed before any load', async () => {
        const { runner } = makeRunner();

        await expect(runner.embed('bonjour')).rejects.toBeInstanceOf(EmbeddingException);
    });

    it('returns the unit vector of the expected dimension', async () => {
        const { embedder, runner } = makeRunner();
        await runner.load(BUNDLE, DIMENSION);

        const vector = await runner.embed('bonjour');

        expect(embedder.embed).toHaveBeenCalledWith('bonjour');
        expect(Array.from(vector)).toEqual(Array.from(UNIT_VECTOR));
    });

    it('rejects a vector of the wrong dimension', async () => {
        const embedder = makeEmbedder();
        embedder.embed.mockResolvedValue(Float32Array.of(1, 0, 0));
        const { runner } = makeRunner(embedder);
        await runner.load(BUNDLE, DIMENSION);

        await expect(runner.embed('bonjour')).rejects.toBeInstanceOf(VectorLengthMismatchException);
    });

    it('rejects a vector that is not unit length', async () => {
        const embedder = makeEmbedder();
        embedder.embed.mockResolvedValue(Float32Array.of(0.5, 0, 0, 0));
        const { runner } = makeRunner(embedder);
        await runner.load(BUNDLE, DIMENSION);

        await expect(runner.embed('bonjour')).rejects.toBeInstanceOf(EmbeddingException);
    });

    it('rejects a vector carrying a non-finite component', async () => {
        const embedder = makeEmbedder();
        embedder.embed.mockResolvedValue(Float32Array.of(Number.NaN, 0, 0, 0));
        const { runner } = makeRunner(embedder);
        await runner.load(BUNDLE, DIMENSION);

        await expect(runner.embed('bonjour')).rejects.toBeInstanceOf(EmbeddingException);
    });

    it('wraps a native embed failure in an EmbeddingException', async () => {
        const embedder = makeEmbedder();
        embedder.embed.mockRejectedValue(new Error('RESOURCE_BUSY'));
        const { runner } = makeRunner(embedder);
        await runner.load(BUNDLE, DIMENSION);

        await expect(runner.embed('bonjour')).rejects.toBeInstanceOf(EmbeddingException);
    });

    it('embeds a batch sequentially in input order', async () => {
        const embedder = makeEmbedder();
        const unitVectorsByText = new Map([
            ['un', Float32Array.of(1, 0, 0, 0)],
            ['deux', Float32Array.of(0, 1, 0, 0)],
            ['trois', Float32Array.of(0, 0, 1, 0)],
        ]);
        let nbActiveCalls = 0;
        let maxActiveCalls = 0;
        embedder.embed.mockImplementation(async (text: string) => {
            nbActiveCalls += 1;
            maxActiveCalls = Math.max(maxActiveCalls, nbActiveCalls);
            await Promise.resolve();
            nbActiveCalls -= 1;

            return unitVectorsByText.get(text) ?? UNIT_VECTOR;
        });
        const { runner } = makeRunner(embedder);
        await runner.load(BUNDLE, DIMENSION);

        const vectors = await runner.embedBatch(['un', 'deux', 'trois']);

        expect(maxActiveCalls).toBe(1);
        expect(vectors.map((vector) => Array.from(vector))).toEqual([
            [1, 0, 0, 0],
            [0, 1, 0, 0],
            [0, 0, 1, 0],
        ]);
    });

    it('disposes the native embedder once and becomes unloaded', async () => {
        const { embedder, runner } = makeRunner();
        await runner.load(BUNDLE, DIMENSION);

        runner.dispose();
        runner.dispose();

        expect(embedder.dispose).toHaveBeenCalledTimes(1);
        expect(runner.isLoaded()).toBe(false);
    });

    it('refuses to embed after dispose and allows a fresh load', async () => {
        const { runner } = makeRunner();
        await runner.load(BUNDLE, DIMENSION);
        runner.dispose();

        await expect(runner.embed('bonjour')).rejects.toBeInstanceOf(EmbeddingException);
        await expect(runner.load(BUNDLE, DIMENSION)).resolves.toBeUndefined();
    });
});
