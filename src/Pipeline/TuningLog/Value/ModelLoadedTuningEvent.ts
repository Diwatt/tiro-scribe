/** ModelLoadedTuningEvent - one ExecuTorch program load: its path and the
 * deduped backend partitions it actually carries. */
export class ModelLoadedTuningEvent {
    public readonly type = 'model_loaded';

    public constructor(
        public readonly programPath: string,
        public readonly backends: readonly string[],
    ) {}
}
