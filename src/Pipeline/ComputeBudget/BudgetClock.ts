/**
 * BudgetClock - the waiting seam of the deferred scheduler loop: hold the
 * duty-cycle pause and the retry waits. Injectable so tests run a fake clock
 * (the required test: a 20 s unit in Gentle pauses 20 s). The unit duration is
 * measured by the worker's own clock.
 */
export interface BudgetClock {
    wait(durationMs: number): Promise<void>;
}
