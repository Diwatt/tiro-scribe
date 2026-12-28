import type { StepKey } from '@/Entity/Value/StepKey';

/**
 * ActivityStepJob - the job the worker is running at the moment: the encounter
 * it belongs to, the step running it, the cursor it started from and the
 * moment the reservation published it. The worker publishes it at the
 * reservation and clears it when the job ends, whatever the outcome.
 */
export class ActivityStepJob {
    public constructor(
        public readonly encounterId: string,
        public readonly step: StepKey,
        public readonly offset: number,
        public readonly startedAtMs: number,
    ) {}
}
