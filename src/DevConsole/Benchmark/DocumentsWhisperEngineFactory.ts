import { File, Paths } from 'expo-file-system';
import { TiroDsp } from 'tiro-dsp';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { AsrException } from '@/Exception';
import {
    AsrEngineIdentity,
    AsrInputNormalizer,
    AsrWaveformPreparer,
    WhisperEngine,
    WhisperModel,
    WhisperModelSetting,
    WhisperTokenDecoder,
} from '@/InferenceModel/Asr';
import type { AsrEngineFactory } from '@/Pipeline';
import { ErrorMessage } from '@/Exception';

/**
 * DocumentsWhisperEngineFactory - the free-decode bench's engine builder: it
 * assembles the production WhisperEngine over the app's real ExecuTorch
 * backend (react-native-executorch, dynamic import so test graphs never pull
 * the native module) from the fixture assets pushed by hand into Documents
 * (generation_config.json, added_tokens.json, vocab.json next to the pushed
 * programs): every id comes from the model's own files, the suppression list
 * is the model's own - exactly what the Mac reference decoded with. The
 * pipeline never reaches here: the catalogue installs Whisper and the runtime
 * registry loads it (RegistryModelLoader).
 */
export class DocumentsWhisperEngineFactory implements AsrEngineFactory {
    /** Identity of the record turbo bundle this factory exercises. */
    public static readonly IDENTITY_NAME = 'whisper-large-v3-turbo-int8';
    public static readonly IDENTITY_VERSION = '8da8w-v2';
    public static readonly DEFAULT_ENCODER_FILE = 'turbo_encode_xnnpack_8da8w-v2.pte';
    public static readonly DEFAULT_STATE_FILE = 'turbo_state_xnnpack_8da8w-v2.pte';

    public constructor(
        private readonly logger: AppLogger,
    ) {}

    public getModelIdentity(): AsrEngineIdentity {
        return new AsrEngineIdentity(
            DocumentsWhisperEngineFactory.IDENTITY_NAME,
            DocumentsWhisperEngineFactory.IDENTITY_VERSION,
        );
    }

    /** The bench passes the manifest's encoder and state paths; the card
     * uses the default Documents files. */
    public async create(encoderPath?: string, statePath?: string): Promise<WhisperEngine> {
        return this.createEngine(
            encoderPath ??
                `${Paths.document.uri.replace('file://', '')}${DocumentsWhisperEngineFactory.DEFAULT_ENCODER_FILE}`,
            statePath ??
                `${Paths.document.uri.replace('file://', '')}${DocumentsWhisperEngineFactory.DEFAULT_STATE_FILE}`,
        );
    }

    private async createEngine(encoderPath: string, statePath: string): Promise<WhisperEngine> {
        const { ReactNativeExecuTorchBackend } = await import(
            '@/InferenceModel/ExecuTorch/ReactNativeExecuTorchBackend'
        );
        const documents = Paths.document.uri.replace('file://', '');
        try {
            const generationConfig = JSON.parse(await new File(`file://${documents}/generation_config.json`).text());
            const addedTokens = JSON.parse(await new File(`file://${documents}/added_tokens.json`).text());
            const vocab = JSON.parse(await new File(`file://${documents}/vocab.json`).text());

            return new WhisperEngine(
                new WhisperModel(new ReactNativeExecuTorchBackend(this.logger)),
                WhisperTokenDecoder.fromAssets(vocab, addedTokens),
                WhisperModelSetting.fromAssets(generationConfig, addedTokens),
                new AsrEngineIdentity(
                    DocumentsWhisperEngineFactory.IDENTITY_NAME,
                    DocumentsWhisperEngineFactory.IDENTITY_VERSION,
                ),
                encoderPath,
                statePath,
                new AsrWaveformPreparer(new AsrInputNormalizer(), new TiroDsp(), this.logger),
                this.logger,
            );
        } catch (error: unknown) {
            throw new AsrException(
                `The free-decode bench needs generation_config.json, added_tokens.json and vocab.json pushed to ` +
                    `Documents next to the programs (${documents}): ${ErrorMessage.describe(error)}`,
            );
        }
    }
}

Container.register(
    DocumentsWhisperEngineFactory,
    () => new DocumentsWhisperEngineFactory(Container.get(AppLogger)),
);
