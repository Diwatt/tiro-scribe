import { EncounterPatientVerdict } from './EncounterPatientVerdict';

/** NumberedPatient - an unnamed patient: it reads by the numbered pseudonym of its creation rank. */
export class NumberedPatient {
    public readonly verdict = EncounterPatientVerdict.Numbered;

    public constructor(
        public readonly patientId: string,
        /** The patient's 1-based creation rank (stable pseudonym). */
        public readonly patientRank: number,
    ) {}
}
