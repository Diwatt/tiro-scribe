/**
 * InferenceModel – base interface of a model-specific inference wrapper:
 * initialize, run and dispose behind the signature InferenceModelRegistry
 * drives. Each model type (speaker_id, VAD, ASR, pitch) brings its own
 * preprocessing and postprocessing inside that run.
 */
export interface InferenceModel<TArgs extends unknown[] = unknown[], TResult = unknown> {
    /**
     * Initialize the model: download files, parse config, create sessions.
     * Safe to call multiple times; subsequent calls are no-ops if already loaded.
     */
    initialize(): Promise<void>;

    /**
     * Release all sessions and clear state to free memory.
     */
    dispose(): Promise<void>;

    /**
     * Return true if the model has been initialized and is ready to run.
     */
    isReady(): Promise<boolean>;

    /**
     * Execute a model-specific inference run; the signature stays loose on
     * purpose, since each model type takes its own arguments.
     */
    run(...args: TArgs): Promise<TResult>;
}
