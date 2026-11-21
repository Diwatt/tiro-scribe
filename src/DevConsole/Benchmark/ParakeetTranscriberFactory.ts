import { Container } from '@/Core/Container';
import { ParakeetAsrModel } from '@/InferenceModel/Asr';
import { InferenceModelRegistry } from '@/InferenceModel/InferenceModelRegistry';
import { ParakeetTranscriber } from './ParakeetTranscriber';
import type { Transcriber } from './Transcriber';
import type { TranscriberFactory } from './TranscriberFactory';

/** Loads Parakeet through the model registry (downloads the bundle on first run). */
export class ParakeetTranscriberFactory implements TranscriberFactory {
    public constructor(private readonly modelRegistry: InferenceModelRegistry) {}

    public async create(): Promise<Transcriber> {
        const model = await this.modelRegistry.getModel<ParakeetAsrModel>(ParakeetAsrModel.CAPABILITY);

        return new ParakeetTranscriber(model);
    }
}

Container.register(
    ParakeetTranscriberFactory,
    () => new ParakeetTranscriberFactory(Container.get(InferenceModelRegistry)),
);
