import type { EncounterPatient } from '@/Entity';
import type { LoadedPatientConfirmation } from './LoadedPatientConfirmation';

/** The subject the encounter is attached to, and the confirmation a provisional
 * voice still waits for; both are null while there is nothing to confirm. */
export class AttachedSubject {
    public constructor(
        public readonly subject: EncounterPatient | null,
        public readonly confirmation: LoadedPatientConfirmation | null,
    ) {}
}
