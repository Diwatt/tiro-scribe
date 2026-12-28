import type { AppLogger } from '@/Core/AppLogger';
import { EmbeddingException } from '@/Exception';
import { AbstractInferenceModel } from '../AbstractInferenceModel';
import type { ExecuTorchRuntime } from '../ExecuTorch';
import type { Downloader } from '../Installation/Downloader';
import type { InferenceModelFileRole } from '../Installation/ModelArtifactStorage';
import { EmbeddingConfig } from './EmbeddingConfig';
import type { TextEmbedderRunner } from './TextEmbedderRunner';
import { EmbeddingBundle } from './Value/EmbeddingBundle';

/**
 * EmbeddingModel - the catalogue model of the embedding capability: it
 * downloads the bundle like any other model and delegates the native runner's
 * lifecycle to TextEmbedderRunner, so the throttle owns when the embedder is
 * resident.
 */
export class EmbeddingModel extends AbstractInferenceModel {
    public static readonly CAPABILITY = 'embedding';

    private static readonly ENCODER_FILE_ROLE: InferenceModelFileRole = 'encoder';
    private static readonly TOKENIZER_FILE_ROLE: InferenceModelFileRole = 'tokenizer';
    private static readonly CONFIG_FILE_ROLE: InferenceModelFileRole = 'config';

    private config: EmbeddingConfig | null = null;

    public constructor(
        downloader: Downloader,
        executorch: ExecuTorchRuntime,
        private readonly runner: TextEmbedderRunner,
        logger: AppLogger,
    ) {
        super(EmbeddingModel.CAPABILITY, downloader, executorch, logger);
    }

    /** Validated model parameters, available after initialize(). */
    public getConfig(): EmbeddingConfig {
        if (this.config === null) {
            throw new EmbeddingException('Embedding model not initialized. Call initialize() first.');
        }

        return this.config;
    }

    public getRunner(): TextEmbedderRunner {
        return this.runner;
    }

    protected async loadBundle(): Promise<void> {
        this.config = await this.loadConfig();
        const model = await this.downloader.getArtifact(EmbeddingModel.CAPABILITY, EmbeddingModel.ENCODER_FILE_ROLE);
        const tokenizer = await this.downloader.getArtifact(
            EmbeddingModel.CAPABILITY,
            EmbeddingModel.TOKENIZER_FILE_ROLE,
        );
        const bundle = new EmbeddingBundle(model.getUri(), tokenizer.getUri(), this.config.promptPrefix);
        await this.runner.load(bundle, this.config.embeddingDim);
    }

    protected releaseBundle(): void {
        this.config = null;
        this.runner.dispose();
    }

    private async loadConfig(): Promise<EmbeddingConfig> {
        const yamlText = await this.bundle.readText(EmbeddingModel.CONFIG_FILE_ROLE, 'Config');
        const config = EmbeddingConfig.fromYamlText(yamlText);
        this.logger.debug('[EmbeddingModel] Config loaded', {
            embeddingDim: config.embeddingDim,
            modelName: config.modelName,
            modelVersion: config.modelVersion,
        });

        return config;
    }
}
