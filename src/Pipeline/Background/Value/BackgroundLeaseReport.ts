import type { Release } from 'background-execution';

/**
 * BackgroundLeaseReport - one closed granted background-processing period: when
 * it opened and closed, how long it stayed open, how many jobs the pipeline
 * finished inside it, with the metrics label naming the context it opened in
 * and the exact release the native side announced. The lifecycle logs one
 * report per grant period into the journal; a run harness clears it into its
 * own metrics.
 */
export class BackgroundLeaseReport {
    public static readonly SESSION_ENDED = 'session_ended';
    public static readonly PROCESSING_STARTED = 'processing_started';
    public static readonly APP_RESUMED = 'app_resumed';
    public static readonly APP_BACKGROUNDED = 'app_backgrounded';

    public constructor(
        public readonly source: string,
        public readonly openedAtMs: number,
        public readonly closedAtMs: number,
        public readonly durationMs: number,
        public readonly nbJobs: number,
        public readonly release: Release,
    ) {}
}
