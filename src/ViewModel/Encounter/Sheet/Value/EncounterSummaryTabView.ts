import type { SummaryContentView } from '@/ViewModel/Encounter/Sheet/Value/SummaryContentView';

/** The encounter fiche's summary tab: the summary case and its not-ready label. */
export class EncounterSummaryTabView {
    public constructor(
        public readonly summary: SummaryContentView,
        public readonly notReady: string | null,
    ) {}
}
