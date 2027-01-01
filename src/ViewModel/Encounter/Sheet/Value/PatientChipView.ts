/** The patient chip of the encounter sheet heading: the name, the color key, the
 * initial and the label of the action that opens the patient's sheet. */
export class PatientChipView {
    public constructor(
        public readonly patientName: string,
        public readonly patientKey: string,
        public readonly patientInitial: string,
        public readonly patientActionLabel: string | null,
    ) {}
}
