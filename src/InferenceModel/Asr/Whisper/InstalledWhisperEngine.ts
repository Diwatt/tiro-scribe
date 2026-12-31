import { TiroDsp } from 'tiro-dsp';
import type { AppLogger } from '@/Core/AppLogger';
import { AsrException, ModelUnavailableException } from '@/Exception';
import { AbstractInferenceModel } from '../../AbstractInferenceModel';
import type { ExecuTorchRuntime } from '../../ExecuTorch';
import type { Downloader } from '../../Installation/Downloader';
import type { InferenceModelFileRole } from '../../Installation/ModelArtifactStorage';
import type { ModelConfigResolver } from '../../Installation/ModelConfigResolver';
import type { AsrEngine } from '../AsrEngine';
import { AsrEngineIdentity } from '../Contract/AsrEngineIdentity';
import type { AsrEngineSpec } from '../Contract/AsrEngineSpec';
import type { AsrTranscription } from '../Contract/AsrTranscription';
import type { AsrTranscriptionRequest } from '../Contract/AsrTranscriptionRequest';
import { AsrInputNormalizer } from './AsrInputNormalizer';
import { AsrWaveformPreparer } from './AsrWaveformPreparer';
import { WhisperModelSetting } from './Value/WhisperModelSetting';
import { WhisperEngine } from './WhisperEngine';
import { WhisperModel } from './WhisperModel';
import { WhisperTokenDecoder } from './WhisperTokenDecoder';
import { ErrorMessage } from '@/Exception';

/**
 * InstalledWhisperEngine - the catalogue-installed AsrEngine: the installer's artifacts read
 * by role (encoder, decoder, tokenizer, added_tokens, generation_config)
 * build the production WhisperEngine over the app's real ExecuTorch backend.
 * The pipeline never downloads the 1.1 GB bundle: an absent install raises
 * ModelUnavailableException so the throttle waits, and the installer owns the
 * download (the ModelInstallationAnnouncer wakes the pipeline when it lands).
 */
export class InstalledWhisperEngine extends AbstractInferenceModel implements AsrEngine {
    public static readonly CAPABILITY = 'asr';
    private static readonly ENCODER_ROLE: InferenceModelFileRole = 'encoder';
    private static readonly DECODER_ROLE: InferenceModelFileRole = 'decoder';
    private static readonly TOKENIZER_ROLE: InferenceModelFileRole = 'tokenizer';
    private static readonly ADDED_TOKENS_ROLE: InferenceModelFileRole = 'added_tokens';
    private static readonly GENERATION_CONFIG_ROLE: InferenceModelFileRole = 'generation_config';

    private engine: WhisperEngine | null = null;

    public constructor(
        downloader: Downloader,
        private readonly configResolver: ModelConfigResolver,
        executorch: ExecuTorchRuntime,
        logger: AppLogger,
    ) {
        super(InstalledWhisperEngine.CAPABILITY, downloader, executorch, logger);
    }

    public getProfile(): AsrEngineSpec {
        return this.requireEngine().getProfile();
    }

    public async isReady(): Promise<boolean> {
        return this.engine != null && (await this.engine.isReady());
    }

    public async transcribe(audio: Float32Array, options: AsrTranscriptionRequest): Promise<AsrTranscription> {
        return this.requireEngine().transcribe(audio, options);
    }

    public async initialize(): Promise<void> {
        if (!(await this.configResolver.isInstalled(InstalledWhisperEngine.CAPABILITY))) {
            throw new ModelUnavailableException('the asr model is not installed yet: the installer owns the download');
        }
        await super.initialize();
    }

    public async dispose(): Promise<void> {
        if (this.engine != null) {
            await this.engine.dispose();
            this.engine = null;
        }
        await super.dispose();
    }

    protected async loadBundle(): Promise<void> {
        const encoderPath = await this.getProgramPath(InstalledWhisperEngine.ENCODER_ROLE);
        const statePath = await this.getProgramPath(InstalledWhisperEngine.DECODER_ROLE);
        const vocab = InstalledWhisperEngine.parseAsset(await this.bundle.readText(InstalledWhisperEngine.TOKENIZER_ROLE, 'vocab'), 'vocab.json');
        const addedTokens = InstalledWhisperEngine.parseAsset(
            await this.bundle.readText(InstalledWhisperEngine.ADDED_TOKENS_ROLE, 'added tokens'),
            'added_tokens.json',
        );
        const generationConfig = InstalledWhisperEngine.parseAsset(
            await this.bundle.readText(InstalledWhisperEngine.GENERATION_CONFIG_ROLE, 'generation config'),
            'generation_config.json',
        );
        const config = await this.configResolver.resolve(InstalledWhisperEngine.CAPABILITY);
        const identity = AsrEngineIdentity.fromConfig(config);
        const { ReactNativeExecuTorchBackend } = await import('../../ExecuTorch/ReactNativeExecuTorchBackend');

        this.engine = new WhisperEngine(
            new WhisperModel(new ReactNativeExecuTorchBackend(this.logger)),
            WhisperTokenDecoder.fromAssets(vocab, addedTokens),
            WhisperModelSetting.fromAssets(generationConfig, addedTokens),
            identity,
            encoderPath,
            statePath,
            new AsrWaveformPreparer(new AsrInputNormalizer(), new TiroDsp(), this.logger),
            this.logger,
        );
        await this.engine.initialize();
    }

    protected releaseBundle(): void {
        this.engine = null;
    }

    /** The backend's missing-file gate and the native load take a plain path,
     * never a file:// URI. */
    private async getProgramPath(role: InferenceModelFileRole): Promise<string> {
        const artifact = await this.downloader.getArtifact(InstalledWhisperEngine.CAPABILITY, role);

        return artifact.getUri().replace(/^file:\/\//, '');
    }

    private static parseAsset(text: string, fileName: string): unknown {
        try {
            return JSON.parse(text);
        } catch (error: unknown) {
            throw new AsrException(
                `The installed ${fileName} is not valid JSON: ${ErrorMessage.describe(error)}`,
            );
        }
    }

    private requireEngine(): WhisperEngine {
        if (this.engine == null) {
            throw new AsrException('the asr engine is not initialized: initialize() must run before use');
        }

        return this.engine;
    }
}
