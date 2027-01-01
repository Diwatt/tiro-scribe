import type { EncounterPatient } from '@/Entity';

/** The patient an encounter is attributed to, and where the encounter ranks among
 * that patient's encounters; the rank is null without a patient. */
export class RankedPatient {
    public constructor(
        public readonly patient: EncounterPatient | null,
        public readonly rank: number | null,
    ) {}
}
