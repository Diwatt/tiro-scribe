/**
 * PipelineRunSnapshot - observable state of the dev PipelineRunner: the step
 * queue progress over one encounter recording (units run, persisted card and
 * window counts) for the dev screen.
 */
export class PipelineRunSnapshot {
    public static create(): PipelineRunSnapshot {
        return new PipelineRunSnapshot(false, 'idle', null, 0, 0, 0, null);
    }

    public constructor(
        public readonly isLoading: boolean,
        public readonly status: string,
        public readonly encounterUuid: string | null,
        public readonly nbUnits: number,
        public readonly nbSpokenPhrases: number,
        public readonly nbWindows: number,
        public readonly error: string | null,
    ) {}
}
