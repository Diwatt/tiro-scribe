/**
 * RegistryModelLoader tests: the steps' model ids resolve onto the
 * catalogue-installed runtime models, asr included; unload disposes the asr
 * engine; an unknown model id stays unavailable. An absent install is the
 * model's own gate (Whisper.initialize), not the loader's business.
 */

import { AsrStep, RegistryModelLoader, VadStep } from '@/Pipeline';
import { ModelUnavailableException } from '@/Exception';
import { Whisper } from '@/InferenceModel/Asr';

const mockRuntime = { getModel: jest.fn() };

const loaderOf = (): RegistryModelLoader => new RegistryModelLoader(mockRuntime as never);

describe('RegistryModelLoader', () => {
    let loader: RegistryModelLoader;

    beforeEach(() => {
        jest.clearAllMocks();
        loader = loaderOf();
    });

    it('the catalogue-installed asr model loads through the runtime registry', async () => {
        const installed = { engine: true };
        mockRuntime.getModel.mockResolvedValue(installed);

        await expect(loader.load(AsrStep.MODEL_ID)).resolves.toBe(installed);
        expect(mockRuntime.getModel).toHaveBeenCalledWith(Whisper.CAPABILITY);
    });

    it('unload disposes the asr engine', async () => {
        const engine = { dispose: jest.fn(async (): Promise<void> => {}) };

        await loader.unload(AsrStep.MODEL_ID, engine);

        expect(engine.dispose).toHaveBeenCalled();
    });

    it('an unknown model id stays unavailable', async () => {
        await expect(loader.load('unknown-model')).rejects.toThrow(ModelUnavailableException);
    });

    it('the vad model keeps loading through the runtime registry', async () => {
        const vad = { detector: true };
        mockRuntime.getModel.mockResolvedValue(vad);

        await expect(loader.load(VadStep.MODEL_ID)).resolves.toBe(vad);
        expect(mockRuntime.getModel).toHaveBeenCalledWith('vad');
    });
});
