import type { AppLogger } from '@/Core/AppLogger';
import { EmbeddingException } from '@/Exception';
import { EmbeddingModel } from '@/InferenceModel/Embedding/EmbeddingModel';
import type { TextEmbedderRunner } from '@/InferenceModel/Embedding/TextEmbedderRunner';
import type { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { ExecuTorchRuntime } from '@/InferenceModel/ExecuTorch/ExecuTorchRuntime';
import type { EmbeddingBundle } from '@/InferenceModel/Embedding/Value/EmbeddingBundle';

jest.mock('@/Core/Container', () => ({
    Container: {
        get: jest.fn(() => undefined),
        register: jest.fn(),
    },
}));

const CONFIG_YAML = [
    'embedding_args:',
    '  embedding_dim: 384',
    '  model_name: paraphrase-multilingual-minilm-l12-v2',
    '  model_version: 8da4w',
].join('\n');

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

interface Harness {
    downloader: { ensureDownloaded: jest.Mock; getArtifact: jest.Mock; repairIfCorrupted: jest.Mock };
    model: EmbeddingModel;
    runner: { dispose: jest.Mock; load: jest.Mock };
}

const makeArtifact = (uri: string, text: string | null = null) => ({
    getText: async (): Promise<string | null> => text,
    getUri: (): string => uri,
});

const makeModel = (configYaml = CONFIG_YAML): Harness => {
    const runner = { dispose: jest.fn(), load: jest.fn(async () => {}) };
    const downloader = {
        ensureDownloaded: jest.fn(async () => {}),
        getArtifact: jest.fn(async (_capability: string, role: string) => {
            if (role === 'config') {
                return makeArtifact('/bundle/config.yaml', configYaml);
            }
            if (role === 'encoder') {
                return makeArtifact('file:///bundle/encoder.pte');
            }

            return makeArtifact('file:///bundle/tokenizer.json');
        }),
        repairIfCorrupted: jest.fn(async () => false),
    };

    return {
        downloader,
        model: new EmbeddingModel(
            downloader as unknown as Downloader,
            {} as unknown as ExecuTorchRuntime,
            runner as unknown as TextEmbedderRunner,
            makeLogger(),
        ),
        runner,
    };
};

describe(EmbeddingModel, () => {
    it('exposes the embedding capability name', () => {
        expect(EmbeddingModel.CAPABILITY).toBe('embedding');
    });

    it('exposes the injected runner before any initialization', () => {
        const { model, runner } = makeModel();

        expect(model.getRunner()).toBe(runner);
    });

    it('refuses to hand out a config before initialize', () => {
        const { model } = makeModel();

        expect(() => model.getConfig()).toThrow(EmbeddingException);
    });

    it('reads the config, loads the encoder and tokenizer and hands the bundle to the runner', async () => {
        const { downloader, model, runner } = makeModel();

        await model.initialize();

        expect(downloader.ensureDownloaded).toHaveBeenCalledWith('embedding');
        expect(runner.load).toHaveBeenCalledTimes(1);
        const [bundle, dimension] = runner.load.mock.calls[0] as [EmbeddingBundle, number];
        expect(bundle.modelPath).toBe('/bundle/encoder.pte');
        expect(bundle.tokenizerPath).toBe('/bundle/tokenizer.json');
        expect(bundle.defaultPrompt).toBeUndefined();
        expect(dimension).toBe(384);
        expect(model.getConfig().embeddingDim).toBe(384);
        expect(model.getConfig().modelName).toBe('paraphrase-multilingual-minilm-l12-v2');
        expect(await model.isReady()).toBe(true);
    });

    it('forwards the prompt prefix as the bundle default prompt', async () => {
        const { model, runner } = makeModel(`${CONFIG_YAML}\n  prompt_prefix: 'query: '`);
        await model.initialize();

        const [bundle] = runner.load.mock.calls[0] as [EmbeddingBundle, number];
        expect(bundle.defaultPrompt).toBe('query: ');
    });

    it('disposes the runner and clears the config on dispose', async () => {
        const { model, runner } = makeModel();
        await model.initialize();

        await model.dispose();

        expect(runner.dispose).toHaveBeenCalledTimes(1);
        expect(() => model.getConfig()).toThrow(EmbeddingException);
        expect(await model.isReady()).toBe(false);
    });

    it('propagates an invalid config failure', async () => {
        const { model } = makeModel('model_args: {}');

        await expect(model.initialize()).rejects.toThrow('Embedding config.yaml is missing expected model parameters');
    });
});
