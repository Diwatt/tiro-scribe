import { EncounterSubjectVerdict } from './EncounterSubjectVerdict';

/** NamedSubject - the patient a named subject reads by: its therapist-given label. */
export class NamedSubject {
    public readonly verdict = EncounterSubjectVerdict.Named;

    public constructor(
        public readonly patientId: string,
        public readonly label: string,
    ) {}
}
