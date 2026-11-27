import type { Release } from 'background-execution';

/**
 * GrantPeriodReport - one closed granted background-processing period: when
 * it opened and closed, how long it stayed open, how many units the pipeline
 * finished inside it, with the metrics label naming the context it opened in
 * and the exact release the native side announced. The lifecycle logs one
 * report per grant period into the journal; a run harness clears it into its
 * own metrics.
 */
export class GrantPeriodReport {
    public static readonly SESSION_ENDED = 'session_ended';

    public constructor(
        public readonly source: string,
        public readonly openedAtMs: number,
        public readonly closedAtMs: number,
        public readonly durationMs: number,
        public readonly nbUnits: number,
        public readonly release: Release,
    ) {}
}
