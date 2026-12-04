import type { StepKey } from '@/Entity/StepKey';

/**
 * FinishedJob - the last job the worker ran to its end: the step it ran, how
 * long it took and whether it succeeded. The compute throttle publishes it at
 * the finished-job report; the dev overlay reads it.
 */
export class FinishedJob {
    public constructor(
        public readonly step: StepKey,
        public readonly durationMs: number,
        public readonly succeeded: boolean,
    ) {}
}
