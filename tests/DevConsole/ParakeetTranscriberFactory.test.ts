import { ParakeetAsrModel } from '@/InferenceModel/Asr';
import { ParakeetRunResult } from '@/InferenceModel/Asr/Parakeet/ParakeetRunResult';
import { ParakeetTranscriberFactory } from '@/DevConsole/Benchmark/ParakeetTranscriberFactory';
import type { InferenceModelRegistry } from '@/InferenceModel/InferenceModelRegistry';

const makeModel = (): { run: jest.Mock; dispose: jest.Mock } => ({
    run: jest
        .fn()
        .mockResolvedValue(new ParakeetRunResult('Atomes et matière.', [12, 13, 14, 15], [0, 0, 0, 0], 1, 2, 3, 6, 4, 3)),
    dispose: jest.fn().mockResolvedValue(undefined),
});

const makeFactory = (model: ReturnType<typeof makeModel>): {
    factory: ParakeetTranscriberFactory;
    modelRegistry: { getModel: jest.Mock };
} => {
    const modelRegistry = { getModel: jest.fn().mockResolvedValue(model) } as unknown as InferenceModelRegistry;
    const factory = new ParakeetTranscriberFactory(modelRegistry);

    return { factory, modelRegistry: modelRegistry as unknown as { getModel: jest.Mock } };
};

describe('ParakeetTranscriberFactory', () => {
    it('loads the asr capability through the model registry', async () => {
        const model = makeModel();
        const { factory, modelRegistry } = makeFactory(model);

        const transcriber = await factory.create();

        expect(modelRegistry.getModel).toHaveBeenCalledTimes(1);
        expect(modelRegistry.getModel).toHaveBeenCalledWith(ParakeetAsrModel.CAPABILITY);
        expect(transcriber).toBeDefined();
    });

    it('routes transcribe to the asr model and ignores the language tag', async () => {
        const model = makeModel();
        const { factory } = makeFactory(model);
        const transcriber = await factory.create();
        const audio = new Float32Array([0, 0.5, -0.5]);

        const transcript = await transcriber.transcribe(audio, 'en');

        expect(transcript).toBe('Atomes et matière.');
        expect(model.run).toHaveBeenCalledTimes(1);
        expect(model.run).toHaveBeenCalledWith(audio);
    });

    it('routes dispose to the asr model', async () => {
        const model = makeModel();
        const { factory } = makeFactory(model);
        const transcriber = await factory.create();

        await transcriber.dispose();

        expect(model.dispose).toHaveBeenCalledTimes(1);
    });
});
