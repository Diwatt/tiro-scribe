import type { Encounter, EncounterPatient } from '@/Entity';

/** The patient identification screen's facts: the encounter, its patient, the
 * summary paragraphs, the proposals drawn from it and the optional closest
 * confirmed patient. */
export class LoadedPatientIdentification {
    public constructor(
        public readonly encounter: Encounter,
        public readonly patientUuid: string,
        public readonly patient: EncounterPatient | null,
        public readonly isProvisional: boolean,
        public readonly summaryParagraphs: readonly string[],
        public readonly pseudonymProposals: readonly string[],
        public readonly closest: EncounterPatient | null,
    ) {}
}
