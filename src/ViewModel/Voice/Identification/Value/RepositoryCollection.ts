import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { PatientRepository } from '@/Repository/PatientRepository';

/** The repositories the identification writes its association through. */
export class RepositoryCollection {
    public constructor(
        public readonly encounter: EncounterRepository,
        public readonly patient: PatientRepository,
    ) {}
}
