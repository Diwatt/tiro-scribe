import type { EncounterPatient } from '@/Entity';

/** The grey-zone confirmation facts of a provisional encounter: the
 * provisional patient to confirm or reassign and, when unique, the closest
 * confirmed subject. */
export class LoadedPatientConfirmation {
    public constructor(
        public readonly provisionalPatientId: string,
        public readonly closest: EncounterPatient | null,
    ) {}
}
