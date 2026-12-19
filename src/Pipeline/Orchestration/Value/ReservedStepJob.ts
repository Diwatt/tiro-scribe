import type { Encounter } from '@/Entity/Encounter';
import type { QueueItem } from '@/Entity/QueueItem';
import type { Step } from '../../Step';

/** The job reserved on the queue and ready for the throttle call: its step, its
 * encounter and the reserved item. */
export class ReservedStepJob {
    public constructor(
        public readonly step: Step,
        public readonly encounter: Encounter,
        public readonly item: QueueItem,
    ) {}
}
