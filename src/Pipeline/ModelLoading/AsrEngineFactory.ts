import type { AsrEngine, AsrEngineIdentity } from '@/InferenceModel/Asr';

/**
 * AsrEngineFactory - creates the ASR engine for one step session: created once,
 * initialized, disposed at the end (the model lifecycle is the session's, never
 * the segment's). The factory declares the artifact identity it builds engines
 * for, without loading it — the pipeline stamps it on the queue items as the
 * model-version invalidation key; the engine instance reports the same at
 * runtime. Production wiring arrives with the model catalogue (T2); the dev
 * wiring wraps the bench factory.
 */
export interface AsrEngineFactory {
    getModelIdentity(): AsrEngineIdentity;
    create(): Promise<AsrEngine>;
}
