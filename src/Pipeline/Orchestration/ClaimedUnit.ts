import type { Encounter } from '@/Entity/Encounter';
import type { QueueItem } from '@/Entity/QueueItem';
import type { Step } from '../Step';

/** The unit claimed on the queue and ready for the budget call: its step, its
 * encounter and the claimed item. */
export class ClaimedUnit {
    public constructor(
        public readonly step: Step,
        public readonly encounter: Encounter,
        public readonly item: QueueItem,
    ) {}
}
