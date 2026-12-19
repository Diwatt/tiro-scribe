/**
 * Pace - the pace the scheduler applies between work jobs: Full ignores the
 * cooldown, Normal and Gentle cooldown between jobs, Paused stops the queue.
 */
export enum Pace {
    Full = 'full',
    Normal = 'normal',
    Gentle = 'gentle',
    Paused = 'paused',
}
