import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { UnsupportedCapabilityException } from '@/Exception';
import type { AbstractInferenceModel } from './AbstractInferenceModel';
import { AsrEngineSetting } from './Asr/AsrEngineSetting';
import { AsrEngineKind } from './Asr/Contract/AsrEngineKind';
import { AsrEngineProfile } from './Asr/Contract/AsrEngineProfile';
import { Downloader } from './Installation/Downloader';
import { ModelConfigResolver } from './Installation/ModelConfigResolver';

/**
 * InferenceModelRegistry – Single entry point of the inference stack. Every capability is a
 * self-managed ExecuTorch pipeline: the model owns its engine end to end — it
 * downloads its own bundle and drives the ExecuTorch runtime itself (the
 * InferenceModelRegistry never attaches an ONNX session) — so this class only resolves,
 * initializes and caches model instances per capability.
 */
export class InferenceModelRegistry {
    private models = new Map<string, AbstractInferenceModel>();
    private engineKinds = new Map<string, AsrEngineKind>();
    private isInitialized = false;

    public constructor(
        private readonly logger: AppLogger,
        private readonly downloader: Downloader,
        private readonly configResolver: ModelConfigResolver,
        private readonly asrEngineSetting: AsrEngineSetting,
    ) {}

    public async initialize(): Promise<void> {
        if (this.isInitialized) {
            return;
        }

        this.isInitialized = true;
        this.logger.debug('[InferenceModelRegistry] Initialized');
    }

    public async dispose(): Promise<void> {
        for (const model of this.models.values()) {
            await model.dispose();
        }
        this.models.clear();
        this.engineKinds.clear();

        this.isInitialized = false;
        this.logger.debug('[InferenceModelRegistry] Disposed all models');
    }

    public async isReady(): Promise<boolean> {
        return this.isInitialized;
    }

    public async load(capability: string): Promise<void> {
        const cached = this.models.get(capability);
        if (cached != null && this.isStaleEngine(capability)) {
            await this.releaseModel(capability, cached);
        }
        const current = this.models.get(capability);
        if (current == null) {
            const model = await this.createModel(capability);
            // Initialize before caching: a failed initialization must not brick
            // the capability — the next load retries with a fresh instance.
            await model.initialize();
            this.models.set(capability, model);
            this.recordEngineKind(capability);

            return;
        }
        // The model store may have freed this instance: initialize() rebuilds it
        // from the installed artifacts instead of handing out a dead engine.
        if (!(await current.isReady())) {
            await current.initialize();
        }
    }

    public async getModel<T extends AbstractInferenceModel>(capability: string): Promise<T> {
        await this.load(capability);
        const model = this.models.get(capability);
        if (!model) {
            throw new UnsupportedCapabilityException(`Model ${capability} could not be loaded after initialization`);
        }
        return model as T;
    }

    /** The ASR instance of the previous engine is rebuilt when the DevConsole
     * switched the active engine, so the cached model never shadows the choice. */
    private isStaleEngine(capability: string): boolean {
        if (capability !== AsrEngineProfile.CAPABILITY) {
            return false;
        }

        return this.engineKinds.get(capability) !== this.asrEngineSetting.getKind();
    }

    private recordEngineKind(capability: string): void {
        if (capability === AsrEngineProfile.CAPABILITY) {
            this.engineKinds.set(capability, this.asrEngineSetting.getKind());
        }
    }

    private async releaseModel(capability: string, model: AbstractInferenceModel): Promise<void> {
        this.models.delete(capability);
        this.engineKinds.delete(capability);
        await model.dispose();
    }

    private async createModel(capability: string): Promise<AbstractInferenceModel> {
        switch (capability) {
            case 'speaker_id': {
                const { SpeakerId } = await import('./SpeakerRecognition/SpeakerId');
                return new SpeakerId(this.downloader, await this.createExecuTorchRuntime(), this.logger);
            }
            case 'vad': {
                const { Vad } = await import('./Vad/Vad');
                return new Vad(this.downloader, await this.createExecuTorchRuntime(), this.logger);
            }
            case 'pitch': {
                const { Pitch } = await import('./Pitch/Pitch');
                return new Pitch(this.downloader, await this.createExecuTorchRuntime(), this.logger);
            }
            case 'asr': {
                if (this.asrEngineSetting.getKind() === AsrEngineKind.ParakeetUltra) {
                    const { InstalledParakeetEngine } = await import('./Asr/Parakeet/InstalledParakeetEngine');
                    return new InstalledParakeetEngine(
                        this.downloader,
                        this.configResolver,
                        await this.createExecuTorchRuntime(),
                        this.logger,
                    );
                }
                const { InstalledWhisperEngine } = await import('./Asr/Whisper/InstalledWhisperEngine');
                return new InstalledWhisperEngine(
                    this.downloader,
                    this.configResolver,
                    await this.createExecuTorchRuntime(),
                    this.logger,
                );
            }
            case 'llm': {
                const { LlmModel } = await import('./Llm/LlmModel');
                const { LlmRunner } = await import('./Llm/LlmRunner');
                return new LlmModel(
                    this.downloader,
                    await this.createExecuTorchRuntime(),
                    Container.get(LlmRunner),
                    this.logger,
                );
            }
            case 'embedding': {
                const { EmbeddingModel } = await import('./Embedding/EmbeddingModel');
                const { TextEmbedderRunner } = await import('./Embedding/TextEmbedderRunner');
                return new EmbeddingModel(
                    this.downloader,
                    await this.createExecuTorchRuntime(),
                    Container.get(TextEmbedderRunner),
                    this.logger,
                );
            }
            default:
                throw new UnsupportedCapabilityException(`Unknown model capability: ${capability}`);
        }
    }

    private async createExecuTorchRuntime(): Promise<import('./ExecuTorch').ExecuTorchRuntime> {
        const { ExecuTorchRuntime } = await import('./ExecuTorch');
        const { ReactNativeExecuTorchBackend } = await import('./ExecuTorch/ReactNativeExecuTorchBackend');

        return new ExecuTorchRuntime(new ReactNativeExecuTorchBackend(this.logger));
    }
}

Container.register(
    InferenceModelRegistry,
    () =>
        new InferenceModelRegistry(
            Container.get(AppLogger),
            Container.get(Downloader),
            Container.get(ModelConfigResolver),
            Container.get(AsrEngineSetting),
        ),
);
