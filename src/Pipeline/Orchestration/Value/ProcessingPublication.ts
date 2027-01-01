import type { PipelineActivity } from '../PipelineActivity';
import type { StepCompletionAnnouncer } from '../StepCompletionAnnouncer';

/**
 * ProcessingPublication - where the orchestration publishes what it does: the
 * activity reading the overlay and the screens observe, and the finished step
 * announced to them.
 */
export class ProcessingPublication {
    public constructor(
        public readonly activity: PipelineActivity,
        public readonly stepCompletionAnnouncer: StepCompletionAnnouncer,
    ) {}
}
