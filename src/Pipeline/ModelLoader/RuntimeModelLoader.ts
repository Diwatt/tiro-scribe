import type { AsrEngine } from '@/InferenceModel/Asr';
import { Vad } from '@/InferenceModel/Model';
import { Container } from '@/Core/Container';
import { ModelUnavailableException } from '@/Exception';
import { Runtime } from '@/InferenceModel/Runtime';
import type { ModelLoader } from '../ComputeBudget/ModelCache';
import { AsrStep } from '@/Pipeline/Step/AsrStep';
import { VadStep } from '@/Pipeline/Step/VadStep';
import { WhisperBenchAsrEngineFactory } from './WhisperBenchAsrEngineFactory';

/**
 * RuntimeModelLoader - DEV WIRING ONLY: maps the steps' model ids onto the dev
 * engines. The asr engine is created and initialized once per load and
 * disposed at the budget's eviction; the vad model is the shared runtime
 * model. Production wiring comes with the model catalogue (T2).
 */
export class RuntimeModelLoader implements ModelLoader {
    public constructor(private readonly runtime: Runtime) {}

    public async load(modelId: string): Promise<unknown> {
        if (modelId === VadStep.MODEL_ID) {
            return this.runtime.getModel<Vad>(Vad.CAPABILITY);
        }
        if (modelId === AsrStep.MODEL_ID) {
            const engine = await new WhisperBenchAsrEngineFactory().create();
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

Container.register(RuntimeModelLoader, () => new RuntimeModelLoader(Container.get(Runtime)));
