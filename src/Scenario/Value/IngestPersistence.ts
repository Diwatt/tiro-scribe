import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { TherapistRepository } from '@/Repository/TherapistRepository';
import type { IngestJournal } from '../IngestJournal';

/**
 * IngestPersistence - the persisted side of an ingestion: the current
 * therapist, the encounter rows and the journal of the sessions already queued.
 */
export class IngestPersistence {
    public constructor(
        public readonly encounterRepository: EncounterRepository,
        public readonly therapistRepository: TherapistRepository,
        public readonly journal: IngestJournal,
    ) {}
}
