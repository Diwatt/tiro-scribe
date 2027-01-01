import type { AsrEngine, AsrEngineIdentity } from '@/InferenceModel/Asr';

/**
 * AsrEngineFactory - creates the ASR engine for one step session: created,
 * initialized and disposed with the session, never per segment. It declares,
 * without loading it, the artifact identity the pipeline stamps on the queue
 * items as the model-version invalidation key.
 */
export interface AsrEngineFactory {
    getModelIdentity(): AsrEngineIdentity;
    create(): Promise<AsrEngine>;
}
