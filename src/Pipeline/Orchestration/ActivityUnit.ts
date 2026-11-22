import type { StepKey } from '@/Entity/StepKey';

/**
 * ActivityUnit - the unit the worker is running at the moment: the encounter
 * it belongs to, the step running it and the cursor it started from. The
 * worker publishes it at the claim and clears it when the unit ends, whatever
 * the outcome.
 */
export class ActivityUnit {
    public constructor(
        public readonly encounterId: string,
        public readonly step: StepKey,
        public readonly offset: number,
    ) {}
}
