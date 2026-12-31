import { EncounterPatientVerdict } from './EncounterPatientVerdict';

/** NamedPatient - the patient a named subject reads by: its therapist-given label. */
export class NamedPatient {
    public readonly verdict = EncounterPatientVerdict.Named;

    public constructor(
        public readonly patientId: string,
        public readonly label: string,
    ) {}
}
