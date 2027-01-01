import type { Release } from 'background-execution';

/**
 * BackgroundLeaseReport - one closed granted background-processing period: when
 * it opened and closed, its duration, how many jobs the pipeline finished inside
 * it, the metrics label naming the context it opened in and the exact release
 * the native side announced.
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
