import { Container } from '@/Core/Container';
import { ParakeetAsrModel } from '@/InferenceModel/Asr';
import { InferenceModelRegistry } from '@/InferenceModel/InferenceModelRegistry';
import type { SpeechToTextRunner, SpeechToTextRunnerFactory } from '../State/SpeechToTextBenchmark';
import { ParakeetRunner } from './ParakeetRunner';

/**
 * Loads the Parakeet ASR capability through the InferenceModelRegistry (bundle download
 * included on first run) and adapts it to the engine-agnostic
 * SpeechToTextRunner contract.
 */
export class ParakeetRunnerFactory implements SpeechToTextRunnerFactory {
    public constructor(private readonly runtime: InferenceModelRegistry) {}

    public async create(): Promise<SpeechToTextRunner> {
        const model = await this.runtime.getModel<ParakeetAsrModel>(ParakeetAsrModel.CAPABILITY);

        return new ParakeetRunner(model);
    }
}

Container.register(
    ParakeetRunnerFactory,
    () => new ParakeetRunnerFactory(Container.get(InferenceModelRegistry)),
);
