import type { SubjectChipView } from './SubjectChipView';

/** The encounter sheet's heading: its subject, date, duration, rank and the
 * two tags that tell how the encounter was processed. */
export class HeadingView {
    public constructor(
        public readonly subject: SubjectChipView,
        public readonly title: string,
        public readonly duration: string,
        public readonly rank: string | null,
        public readonly deviceTag: string,
        public readonly recoveryNotice: string | null,
    ) {}
}
