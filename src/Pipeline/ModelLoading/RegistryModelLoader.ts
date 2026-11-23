import type { AsrEngine } from '@/InferenceModel/Asr';
import { Vad } from '@/InferenceModel/Vad';
import { Whisper } from '@/InferenceModel/Asr';
import { Container } from '@/Core/Container';
import { ModelUnavailableException } from '@/Exception';
import { InferenceModelRegistry } from '@/InferenceModel/InferenceModelRegistry';
import type { ModelLoader } from './ModelLoader';
import { AsrStep } from '@/Pipeline/Step/AsrStep';
import { VadStep } from '@/Pipeline/Step/VadStep';

/**
 * RegistryModelLoader - maps the steps' model ids onto the catalogue-installed
 * runtime models. An absent install raises ModelUnavailableException from the
 * model itself: the budget waits and the installer owns the download - there
 * is no local-asset path anymore, the catalogue is the only source.
 */
export class RegistryModelLoader implements ModelLoader {
    public constructor(private readonly runtime: InferenceModelRegistry) {}

    public async load(modelId: string): Promise<unknown> {
        if (modelId === VadStep.MODEL_ID) {
            return this.runtime.getModel<Vad>(Vad.CAPABILITY);
        }
        if (modelId === AsrStep.MODEL_ID) {
            return this.runtime.getModel<Whisper>(Whisper.CAPABILITY);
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
