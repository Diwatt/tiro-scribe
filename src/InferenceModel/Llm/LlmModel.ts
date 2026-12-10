import type { AppLogger } from '@/Core/AppLogger';
import { AbstractInferenceModel } from '../AbstractInferenceModel';
import type { ExecuTorchRuntime } from '../ExecuTorch';
import type { Downloader } from '../Installation/Downloader';
import type { InferenceModelFileRole } from '../Installation/ModelArtifactStorage';
import { LlmRunner } from './LlmRunner';
import { LlmBundle } from './Value/LlmBundle';

/**
 * LlmModel - the catalogue model of the LLM capability: it downloads the bundle
 * like any other model and delegates the native runner's lifecycle to
 * LlmRunner, so the throttle owns when the LLM is resident. Without this
 * indirection the step would drive the model lifecycle itself.
 */
export class LlmModel extends AbstractInferenceModel {
    public static readonly CAPABILITY = LlmRunner.CAPABILITY;

    private static readonly MODEL_FILE_ROLE: InferenceModelFileRole = 'model';
    private static readonly TOKENIZER_CONFIG_FILE_ROLE: InferenceModelFileRole = 'tokenizer_config';
    private static readonly TOKENIZER_FILE_ROLE: InferenceModelFileRole = 'tokenizer';

    public constructor(
        downloader: Downloader,
        executorch: ExecuTorchRuntime,
        private readonly runner: LlmRunner,
        logger: AppLogger,
    ) {
        super(LlmModel.CAPABILITY, downloader, executorch, logger);
    }

    public getRunner(): LlmRunner {
        return this.runner;
    }

    protected async loadBundle(): Promise<void> {
        const model = await this.downloader.getArtifact(LlmModel.CAPABILITY, LlmModel.MODEL_FILE_ROLE);
        const tokenizer = await this.downloader.getArtifact(LlmModel.CAPABILITY, LlmModel.TOKENIZER_FILE_ROLE);
        const tokenizerConfig = await this.downloader.getArtifact(
            LlmModel.CAPABILITY,
            LlmModel.TOKENIZER_CONFIG_FILE_ROLE,
        );

        await this.runner.load(new LlmBundle(model.getUri(), tokenizer.getUri(), tokenizerConfig.getUri()));
    }

    protected releaseBundle(): void {
        this.runner.dispose();
    }
}
