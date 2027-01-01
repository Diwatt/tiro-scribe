import type { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';

/** The repositories the queue reads its queued encounters through. */
export class RepositoryCollection {
    public constructor(
        public readonly queueItem: QueueItemRepository,
        public readonly encounter: EncounterRepository,
        public readonly asrSegment: AsrSegmentRepository,
    ) {}
}
