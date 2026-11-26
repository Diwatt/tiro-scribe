/**
 * GrantPeriodReport - one closed granted background-processing period: how
 * long it stayed open and how many units the pipeline finished inside it,
 * with the metrics label naming the context it opened in. The lifecycle logs
 * one report per grant period into the journal; a run harness clears it into
 * its own metrics.
 */
export class GrantPeriodReport {
    public static readonly SESSION_ENDED = 'session_ended';

    public constructor(
        public readonly source: string,
        public readonly durationMs: number,
        public readonly nbUnits: number,
    ) {}
}
