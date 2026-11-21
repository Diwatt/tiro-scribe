import { File, Paths } from 'expo-file-system';
import { Container } from '@/Core/Container';
import { AsrException } from '@/Exception';
import {
    AsrEngineIdentity,
    WhisperEngine,
    WhisperModel,
    WhisperModelSettings,
    WhisperTokenDecoder,
} from '@/InferenceModel/Asr';
import type { AsrEngineFactory } from './AsrEngineFactory';

/**
 * DocumentsWhisperEngineFactory - DEV WIRING ONLY: the shared engine
 * construction until the model catalogue (T2) owns it, adapted to the
 * pipeline's AsrEngineFactory contract. Assembles the production
 * WhisperEngine over the app's real ExecuTorch backend (react-native-
 * executorch, dynamic import so test graphs never pull the native module)
 * from the fixture assets pushed by hand into Documents (generation_config.
 * json, added_tokens.json, vocab.json next to the pushed programs): every id
 * comes from the model's own files, the suppression list is the model's own —
 * exactly what the Mac reference decoded with. The pipeline scheduler steps
 * receive the factory, not the engine, so each session creates and disposes
 * its own instance.
 */
export class DocumentsWhisperEngineFactory implements AsrEngineFactory {
    /** Identity of the record turbo bundle this factory exercises. */
    public static readonly IDENTITY_NAME = 'whisper-large-v3-turbo-int8';
    public static readonly IDENTITY_VERSION = '8da8w-v2';
    private static readonly DEFAULT_ENCODER_FILE = 'turbo_encode_xnnpack_8da8w-v2.pte';
    private static readonly DEFAULT_STATE_FILE = 'turbo_state_xnnpack_8da8w-v2.pte';

    public getModelIdentity(): AsrEngineIdentity {
        return new AsrEngineIdentity(
            DocumentsWhisperEngineFactory.IDENTITY_NAME,
            DocumentsWhisperEngineFactory.IDENTITY_VERSION,
        );
    }

    /** The bench passes the manifest's encoder and state paths; the pipeline
     * steps use the default Documents files. */
    public async create(encoderPath?: string, statePath?: string): Promise<WhisperEngine> {
        return this.createEngine(
            encoderPath ?? `${Paths.document.uri.replace('file://', '')}${DocumentsWhisperEngineFactory.DEFAULT_ENCODER_FILE}`,
            statePath ?? `${Paths.document.uri.replace('file://', '')}${DocumentsWhisperEngineFactory.DEFAULT_STATE_FILE}`,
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
                new WhisperModel(new ReactNativeExecuTorchBackend()),
                WhisperTokenDecoder.fromAssets(vocab, addedTokens),
                WhisperModelSettings.fromAssets(generationConfig, addedTokens),
                new AsrEngineIdentity(
                    DocumentsWhisperEngineFactory.IDENTITY_NAME,
                    DocumentsWhisperEngineFactory.IDENTITY_VERSION,
                ),
                encoderPath,
                statePath,
            );
        } catch (error: unknown) {
            throw new AsrException(
                `The free-decode bench needs generation_config.json, added_tokens.json and vocab.json pushed to ` +
                    `Documents next to the programs (${documents}): ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }
}

Container.register(DocumentsWhisperEngineFactory, () => new DocumentsWhisperEngineFactory());
