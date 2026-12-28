import type { StepKey } from '@/Entity/Value/StepKey';
import type { StepJobTiming } from '../../Step/Value/StepJobTiming';

/**
 * FinishedStepJob - the last job the worker ran to its end: the step it ran,
 * how long it took, whether it succeeded and the segment timing an ASR job
 * measured (null everywhere else). The compute throttle receives it at the
 * finished-job report; the dev overlay reads it.
 */
export class FinishedStepJob {
    public constructor(
        public readonly step: StepKey,
        public readonly durationMs: number,
        public readonly succeeded: boolean,
        public readonly timing: StepJobTiming | null = null,
    ) {}
}
