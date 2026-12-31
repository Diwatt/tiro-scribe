import type { SummaryContentView } from '@/ViewModel/Encounter/Sheet/Value/SummaryContentView';

/** The encounter sheet's summary tab: the summary case and its not-ready label. */
export class SummaryTabView {
    public constructor(
        public readonly summary: SummaryContentView,
        public readonly notReady: string | null,
        public readonly hasNoteRow = false,
    ) {}
}
