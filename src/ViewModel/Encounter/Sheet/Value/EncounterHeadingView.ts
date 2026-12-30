/** The encounter fiche's heading: its subject, date, duration, rank and the
 * two tags that tell how the encounter was processed. */
export class EncounterHeadingView {
    public constructor(
        public readonly patientName: string,
        public readonly patientKey: string,
        public readonly patientInitial: string,
        public readonly title: string,
        public readonly duration: string,
        public readonly rank: string | null,
        public readonly deviceTag: string,
        public readonly recoveryNotice: string | null,
    ) {}
}
