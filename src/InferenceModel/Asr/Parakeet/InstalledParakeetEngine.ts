import { TiroDsp } from 'tiro-dsp';
import type { AppLogger } from '@/Core/AppLogger';
import { AsrException, ModelUnavailableException } from '@/Exception';
import { PcmSampleConverter } from '@/Math';
import { AbstractInferenceModel } from '../../AbstractInferenceModel';
import type { ExecuTorchRuntime } from '../../ExecuTorch';
import type { Downloader } from '../../Installation/Downloader';
import type { InferenceModelFileRole } from '../../Installation/ModelArtifactStorage';
import type { ModelConfigResolver } from '../../Installation/ModelConfigResolver';
import type { AsrEngine } from '../AsrEngine';
import { AsrEngineIdentity } from '../Contract/AsrEngineIdentity';
import { AsrEngineProfile } from '../Contract/AsrEngineProfile';
import type { AsrEngineSpec } from '../Contract/AsrEngineSpec';
import type { AsrTranscription } from '../Contract/AsrTranscription';
import type { AsrTranscriptionRequest } from '../Contract/AsrTranscriptionRequest';
import { ParakeetModel } from './ParakeetModel';
import { ParakeetTokenizer } from './ParakeetTokenizer';
import { ParakeetUltraEngine } from './ParakeetUltraEngine';
import { ProgramLocation } from './Value/ProgramLocation';
import { ParakeetUltraSetting } from './Value/ParakeetUltraSetting';
import { ErrorMessage } from '@/Exception';

/**
 * InstalledParakeetEngine - the catalogue-installed Parakeet AsrEngine built from the
 * role-read artifacts; an absent install raises ModelUnavailableException.
 */
export class InstalledParakeetEngine extends AbstractInferenceModel implements AsrEngine {
    public static readonly CAPABILITY = AsrEngineProfile.CAPABILITY;
    private static readonly ENCODER_ROLE: InferenceModelFileRole = 'encoder';
    private static readonly DECODER_ROLE: InferenceModelFileRole = 'decoder';
    private static readonly JOINT_ROLE: InferenceModelFileRole = 'joint';
    private static readonly TOKENIZER_ROLE: InferenceModelFileRole = 'tokenizer';
    private static readonly GENERATION_CONFIG_ROLE: InferenceModelFileRole = 'generation_config';

    private engine: ParakeetUltraEngine | null = null;

    public constructor(
        downloader: Downloader,
        private readonly configResolver: ModelConfigResolver,
        executorch: ExecuTorchRuntime,
        logger: AppLogger,
    ) {
        super(InstalledParakeetEngine.CAPABILITY, downloader, executorch, logger);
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
        if (!(await this.configResolver.isInstalled(InstalledParakeetEngine.CAPABILITY))) {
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
        const encoderPath = await this.getProgramPath(InstalledParakeetEngine.ENCODER_ROLE);
        const decoderPath = await this.getProgramPath(InstalledParakeetEngine.DECODER_ROLE);
        const jointPath = await this.getProgramPath(InstalledParakeetEngine.JOINT_ROLE);
        const tokenizer = ParakeetTokenizer.fromAssets(
            InstalledParakeetEngine.parseAsset(await this.bundle.readText(InstalledParakeetEngine.TOKENIZER_ROLE, 'tokenizer'), 'tokenizer.json'),
        );
        const setting = ParakeetUltraSetting.fromAssets(
            InstalledParakeetEngine.parseAsset(
                await this.bundle.readText(InstalledParakeetEngine.GENERATION_CONFIG_ROLE, 'generation config'),
                'generation_config.json',
            ),
        );
        const config = await this.configResolver.resolve(InstalledParakeetEngine.CAPABILITY);
        const identity = AsrEngineIdentity.fromConfig(config);
        const { ReactNativeExecuTorchBackend } = await import('../../ExecuTorch/ReactNativeExecuTorchBackend');

        this.engine = new ParakeetUltraEngine(
            new ParakeetModel(new ReactNativeExecuTorchBackend(this.logger)),
            setting,
            tokenizer,
            new TiroDsp(),
            new PcmSampleConverter(),
            identity,
            new ProgramLocation(encoderPath, decoderPath, jointPath),
        );
        await this.engine.initialize();
    }

    protected releaseBundle(): void {
        this.engine = null;
    }

    /** The backend's missing-file gate and the native load take a plain path,
     * never a file:// URI. */
    private async getProgramPath(role: InferenceModelFileRole): Promise<string> {
        const artifact = await this.downloader.getArtifact(InstalledParakeetEngine.CAPABILITY, role);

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

    private requireEngine(): ParakeetUltraEngine {
        if (this.engine == null) {
            throw new AsrException('the asr engine is not initialized: initialize() must run before use');
        }

        return this.engine;
    }
}
