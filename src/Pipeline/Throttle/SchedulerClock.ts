/**
 * SchedulerClock - the time source of the dosed scheduler loop: measure a
 * unit's duration and wait the duty-cycle pause. Injectable so tests run a
 * fake clock (the required test: a 20 s unit in Gentle pauses 20 s).
 */
export interface SchedulerClock {
    nowMs(): number;

    wait(durationMs: number): Promise<void>;
}
