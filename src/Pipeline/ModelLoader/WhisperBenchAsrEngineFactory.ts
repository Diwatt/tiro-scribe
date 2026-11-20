import { Paths } from 'expo-file-system';
import type { AsrEngine } from '@/InferenceModel/Asr';
import { AsrEngineIdentity } from '@/InferenceModel/Asr';
import type { AsrEngineFactory } from '../Step/AsrEngineFactory';
import { WhisperBenchEngineFactory } from './WhisperBenchEngineFactory';

/**
 * WhisperBenchAsrEngineFactory - DEV WIRING ONLY: adapts the bench Whisper
 * factory to the pipeline's AsrEngineFactory contract with the default record
 * turbo programs pushed into Documents. The pipeline scheduler steps receive
 * the factory, not the engine, so each session creates and disposes its own
 * instance. Production wiring comes with the model catalogue (T2).
 */
export class WhisperBenchAsrEngineFactory implements AsrEngineFactory {
    private static readonly DEFAULT_ENCODER_FILE = 'turbo_encode_xnnpack_8da8w-v2.pte';
    private static readonly DEFAULT_STATE_FILE = 'turbo_state_xnnpack_8da8w-v2.pte';

    public getModelIdentity(): AsrEngineIdentity {
        return new AsrEngineIdentity(
            WhisperBenchEngineFactory.IDENTITY_NAME,
            WhisperBenchEngineFactory.IDENTITY_VERSION,
        );
    }

    public async create(): Promise<AsrEngine> {
        const documents = Paths.document.uri.replace('file://', '');
        const benchFactory = new WhisperBenchEngineFactory();

        return benchFactory.create(
            `${documents}${WhisperBenchAsrEngineFactory.DEFAULT_ENCODER_FILE}`,
            `${documents}${WhisperBenchAsrEngineFactory.DEFAULT_STATE_FILE}`,
        );
    }
}
