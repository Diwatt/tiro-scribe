import { EncounterSubjectVerdict } from './EncounterSubjectVerdict';

/** NumberedSubject - an unnamed patient: it reads by the numbered pseudonym of its creation rank. */
export class NumberedSubject {
    public readonly verdict = EncounterSubjectVerdict.Numbered;

    public constructor(
        public readonly patientId: string,
        /** The patient's 1-based creation rank (stable pseudonym). */
        public readonly patientRank: number,
    ) {}
}
