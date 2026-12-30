import type { Encounter, EncounterSubject } from '@/Entity';

/** The voice identification screen's facts: the encounter, its subject, the
 * summary paragraphs and the optional closest confirmed subject. */
export class LoadedVoiceIdentification {
    public constructor(
        public readonly encounter: Encounter,
        public readonly patientUuid: string,
        public readonly subject: EncounterSubject | null,
        public readonly isProvisional: boolean,
        public readonly summaryParagraphs: readonly string[],
        public readonly closest: EncounterSubject | null,
    ) {}
}
