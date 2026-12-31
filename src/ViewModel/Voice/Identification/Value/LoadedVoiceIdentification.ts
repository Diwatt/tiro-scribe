import type { Encounter, EncounterPatient } from '@/Entity';

/** The voice identification screen's facts: the encounter, its subject, the
 * summary paragraphs, the proposals drawn from it and the optional closest
 * confirmed subject. */
export class LoadedVoiceIdentification {
    public constructor(
        public readonly encounter: Encounter,
        public readonly patientUuid: string,
        public readonly subject: EncounterPatient | null,
        public readonly isProvisional: boolean,
        public readonly summaryParagraphs: readonly string[],
        public readonly pseudonymProposals: readonly string[],
        public readonly closest: EncounterPatient | null,
    ) {}
}
