/** The identity block of a patient's sheet: its uuid, its displayed name, the
 * badge initial and the line that tells how it was recognised. */
export class PatientIdentityView {
    public constructor(
        public readonly patientUuid: string,
        public readonly name: string,
        public readonly patientInitial: string,
        public readonly recognisedLabel: string,
    ) {}
}
