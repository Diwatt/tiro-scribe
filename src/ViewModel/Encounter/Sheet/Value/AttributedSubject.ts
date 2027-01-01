import type { EncounterPatient } from '@/Entity';

/** The subject an encounter is attributed to, and where the encounter ranks among
 * that patient's encounters; the rank is null without a subject. */
export class AttributedSubject {
    public constructor(
        public readonly subject: EncounterPatient | null,
        public readonly rank: number | null,
    ) {}
}
