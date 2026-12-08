/**
 * Pace - the duty-cycle pace the scheduler applies between work
 * jobs (docs/plan-pipeline-live-differe.md § 4): Full ignores the throttle,
 * Normal and Gentle pause between jobs, Paused stops the queue entirely.
 */
export enum Pace {
    Full = 'full',
    Normal = 'normal',
    Gentle = 'gentle',
    Paused = 'paused',
}
