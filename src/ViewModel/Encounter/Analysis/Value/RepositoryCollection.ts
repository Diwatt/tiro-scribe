import type { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { PatientRepository } from '@/Repository/PatientRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';

/** The repositories the analysis follow-up reads one encounter through. */
export class RepositoryCollection {
    public constructor(
        public readonly encounter: EncounterRepository,
        public readonly queueItem: QueueItemRepository,
        public readonly asrSegment: AsrSegmentRepository,
        public readonly patient: PatientRepository,
    ) {}
}
