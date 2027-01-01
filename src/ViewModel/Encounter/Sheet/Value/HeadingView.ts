import type { PatientChipView } from './PatientChipView';

/** The encounter sheet's heading: its subject, date, duration, rank and the
 * two tags that tell how the encounter was processed. */
export class HeadingView {
    public constructor(
        public readonly patient: PatientChipView,
        public readonly title: string,
        public readonly duration: string,
        public readonly rank: string | null,
        public readonly deviceTag: string,
        public readonly recoveryNotice: string | null,
    ) {}
}
