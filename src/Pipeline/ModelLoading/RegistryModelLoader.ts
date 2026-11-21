import type { AsrEngine } from '@/InferenceModel/Asr';
import { Vad } from '@/InferenceModel/Vad';
import { Container } from '@/Core/Container';
import { ModelUnavailableException } from '@/Exception';
import { InferenceModelRegistry } from '@/InferenceModel/InferenceModelRegistry';
import type { ModelLoader } from './ModelLoader';
import { AsrStep } from '@/Pipeline/Step/AsrStep';
import { VadStep } from '@/Pipeline/Step/VadStep';
import { DocumentsWhisperEngineFactory } from './DocumentsWhisperEngineFactory';

/**
 * RegistryModelLoader - DEV WIRING ONLY: maps the steps' model ids onto the
 * dev engines. The asr engine is created and initialized once per load and
 * disposed at the budget's eviction; the vad model is the shared runtime
 * model. Production wiring comes with the model catalogue (T2).
 */
export class RegistryModelLoader implements ModelLoader {
    public constructor(private readonly runtime: InferenceModelRegistry) {}

    public async load(modelId: string): Promise<unknown> {
        if (modelId === VadStep.MODEL_ID) {
            return this.runtime.getModel<Vad>(Vad.CAPABILITY);
        }
        if (modelId === AsrStep.MODEL_ID) {
            const engine = await new DocumentsWhisperEngineFactory().create();
            await engine.initialize();

            return engine;
        }

        throw new ModelUnavailableException(`The model ${modelId} is not available: no wiring loads it`);
    }

    public async unload(modelId: string, model: unknown): Promise<void> {
        if (modelId === AsrStep.MODEL_ID) {
            await (model as AsrEngine).dispose();
        }
    }
}

Container.register(RegistryModelLoader, () => new RegistryModelLoader(Container.get(InferenceModelRegistry)));
