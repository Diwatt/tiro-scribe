/**
 * Clock - the single time seam of the pipeline: the worker measures a unit's
 * duration with now(), the budgets hold the duty-cycle pause and the retry
 * waits with sleep(). Injectable so tests run a fake clock (the required
 * test: a 20 s unit in Gentle sleeps 20 s).
 */
export interface Clock {
    now(): number;
    sleep(durationMs: number): Promise<void>;
}
