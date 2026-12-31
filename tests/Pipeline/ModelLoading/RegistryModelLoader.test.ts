/**
 * RegistryModelLoader tests: the steps' catalogue capabilities resolve onto
 * the runtime registry as-is; unload releases what a disposed-capable model
 * holds. An absent install is the model's own gate (InstalledWhisperEngine.initialize), not
 * the loader's business.
 */

import { RegistryModelLoader } from '@/Pipeline';
import { InstalledWhisperEngine } from '@/InferenceModel/Asr';
import { Vad } from '@/InferenceModel/Vad';

const mockRuntime = { getModel: jest.fn() };

const loaderOf = (): RegistryModelLoader => new RegistryModelLoader(mockRuntime as never);

describe('RegistryModelLoader', () => {
    let loader: RegistryModelLoader;

    beforeEach(() => {
        jest.clearAllMocks();
        loader = loaderOf();
    });

    it('the asr capability resolves through the runtime registry', async () => {
        const installed = { engine: true };
        mockRuntime.getModel.mockResolvedValue(installed);

        await expect(loader.load(InstalledWhisperEngine.CAPABILITY)).resolves.toBe(installed);
        expect(mockRuntime.getModel).toHaveBeenCalledWith(InstalledWhisperEngine.CAPABILITY);
    });

    it('the vad capability keeps resolving through the runtime registry', async () => {
        const vad = { detector: true };
        mockRuntime.getModel.mockResolvedValue(vad);

        await expect(loader.load(Vad.CAPABILITY)).resolves.toBe(vad);
        expect(mockRuntime.getModel).toHaveBeenCalledWith(Vad.CAPABILITY);
    });

    it('unload releases the engine a disposed-capable model holds', async () => {
        const engine = { dispose: jest.fn(async (): Promise<void> => {}) };

        await loader.unload(InstalledWhisperEngine.CAPABILITY, engine);

        expect(engine.dispose).toHaveBeenCalled();
    });

    it('unload leaves a model without dispose untouched', async () => {
        const bare = { detector: true };

        await expect(loader.unload(Vad.CAPABILITY, bare)).resolves.toBeUndefined();
    });
});
