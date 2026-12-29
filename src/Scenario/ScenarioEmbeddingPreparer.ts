import { Container } from '@/Core/Container';
import { EmbeddingModel, ModelConfigResolver } from '@/InferenceModel';
import { Downloader } from '@/InferenceModel/Installation/Downloader';

/**
 * ScenarioEmbeddingPreparer - makes sure the embedding model is installed
 * before a scenario run: `embedding` stays out of the install capabilities so
 * it never blocks a capture, and without it EmbeddingIndexStep would never
 * become ready. Download goes through the regular catalogue and announces
 * itself, so the pipeline wakes on it like on any model install.
 */
export class ScenarioEmbeddingPreparer {
    public constructor(
        private readonly downloader: Downloader,
        private readonly modelConfigResolver: ModelConfigResolver,
    ) {}

    public async prepare(): Promise<void> {
        if (await this.modelConfigResolver.isInstalled(EmbeddingModel.CAPABILITY)) {
            return;
        }

        await this.downloader.ensureDownloaded(EmbeddingModel.CAPABILITY);
    }
}

Container.register(
    ScenarioEmbeddingPreparer,
    () => new ScenarioEmbeddingPreparer(Container.get(Downloader), Container.get(ModelConfigResolver)),
);
