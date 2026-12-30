import type { EncounterSummaryView } from '@/ViewModel/Encounter/Sheet/Value/EncounterSummaryView';

/** The encounter fiche's summary tab: the summary case and its not-ready label. */
export class EncounterSummaryTabView {
    public constructor(
        public readonly summary: EncounterSummaryView,
        public readonly notReady: string | null,
    ) {}
}
