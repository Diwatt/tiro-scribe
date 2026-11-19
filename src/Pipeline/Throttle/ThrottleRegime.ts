/**
 * ThrottleRegime - the duty-cycle regime the scheduler applies between work
 * units (docs/plan-pipeline-live-differe.md § 4): Full ignores the budget,
 * Normal and Gentle pause between units, Paused stops the queue entirely.
 */
export enum ThrottleRegime {
    Full = 'full',
    Normal = 'normal',
    Gentle = 'gentle',
    Paused = 'paused',
}
