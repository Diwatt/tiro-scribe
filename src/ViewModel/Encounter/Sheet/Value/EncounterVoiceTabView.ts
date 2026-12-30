import type { VoiceComparisonView } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonView';
import type { VoiceHistoryView } from '@/ViewModel/Voice/History/Value/VoiceHistoryView';

/** The encounter fiche's voice tab: the comparison verdict, the voice history
 * series, the tab badge and the not-ready label. */
export class EncounterVoiceTabView {
    public constructor(
        public readonly comparison: VoiceComparisonView,
        public readonly history: VoiceHistoryView | null,
        public readonly canOpenVoiceHistory: boolean,
        public readonly badge: string | null,
        public readonly notReady: string | null,
    ) {}
}
