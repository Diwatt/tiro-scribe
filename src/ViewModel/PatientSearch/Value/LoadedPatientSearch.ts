import type { Encounter, EncounterPatient } from '@/Entity';

/** What the subject search reads before any search: the subject and its encounters. */
export class LoadedPatientSearch {
    public constructor(
        public readonly subject: EncounterPatient | null,
        public readonly encounters: readonly Encounter[],
    ) {}
}
