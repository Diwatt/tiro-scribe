import type { StepKey } from '@/Entity/Value/StepKey';

/**
 * StepCompletion - one pipeline step reaching Completed for one encounter: what
 * the step produced (a readable transcript, a provisional subject, a mini
 * summary with its name proposals, a measured voice) is persisted. The
 * intermediate jobs of a step never complete its queue item, so they never
 * produce one of these.
 */
export class StepCompletion {
    public constructor(
        public readonly encounterUuid: string,
        public readonly step: StepKey,
    ) {}
}
