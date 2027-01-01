import type { MomentTimelineView } from './MomentTimelineView';
import type { VoiceTechnicalRow } from './VoiceTechnicalRow';

/** What explains one change once the row is opened: the measure in words, the
 * sentence of the day, the moments it was heard and the folded figures. */
export class ChangeExplanationView {
    public constructor(
        public readonly definition: string,
        public readonly todaySentence: string,
        public readonly technicalRows: readonly VoiceTechnicalRow[],
        public readonly moments: MomentTimelineView | null = null,
    ) {}
}
