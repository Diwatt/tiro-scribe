import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { PatientRepository } from '@/Repository/PatientRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';

/** The repositories the encounter sheet reads an encounter through. */
export class RepositoryCollection {
    public constructor(
        public readonly encounter: EncounterRepository,
        public readonly patient: PatientRepository,
        public readonly queueItem: QueueItemRepository,
    ) {}
}
