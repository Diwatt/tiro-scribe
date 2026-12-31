import type { StepKey } from '@/Entity/Value/StepKey';

/** EncounterDurationEstimate - the expected duration of every step for one
 * encounter: the weights the progress reads. Zero means the step does not
 * count (no model installed, no measurement yet). */
export class EncounterDurationEstimate {
    public constructor(public readonly expectedMsByStep: ReadonlyMap<StepKey, number>) {}

    public getExpectedMs(step: StepKey): number {
        return this.expectedMsByStep.get(step) ?? 0;
    }
}
