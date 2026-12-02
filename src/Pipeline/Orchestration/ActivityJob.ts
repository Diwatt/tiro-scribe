import type { StepKey } from '@/Entity/StepKey';

/**
 * ActivityJob - the job the worker is running at the moment: the encounter
 * it belongs to, the step running it and the cursor it started from. The
 * worker publishes it at the reservation and clears it when the job ends,
 * whatever the outcome.
 */
export class ActivityJob {
    public constructor(
        public readonly encounterId: string,
        public readonly step: StepKey,
        public readonly offset: number,
    ) {}
}
