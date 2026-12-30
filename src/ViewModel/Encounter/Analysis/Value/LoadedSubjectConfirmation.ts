import type { EncounterSubject } from '@/Entity';

/** The grey-zone confirmation facts of a provisional encounter: the
 * provisional patient to confirm or reassign and, when unique, the closest
 * confirmed subject. */
export class LoadedSubjectConfirmation {
    public constructor(
        public readonly provisionalPatientId: string,
        public readonly closest: EncounterSubject | null,
    ) {}
}
