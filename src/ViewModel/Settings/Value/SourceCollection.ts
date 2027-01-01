import type { QueueItemRepository, TherapistRepository } from '@/Repository';
import type { StorageFootprintReader } from '@/Service/StorageFootprintReader';

/** What the settings read the device through: the therapist and queue
 * repositories and the disk footprint reader. */
export class SourceCollection {
    public constructor(
        public readonly therapist: TherapistRepository,
        public readonly queueItem: QueueItemRepository,
        public readonly storageFootprint: StorageFootprintReader,
    ) {}
}
