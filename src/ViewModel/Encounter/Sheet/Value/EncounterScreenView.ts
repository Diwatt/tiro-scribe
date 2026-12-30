import type { EncounterProgressLine } from '@/ViewModel/Encounter/Sheet/Value/EncounterProgressLine';
import type { EncounterHeadingView } from './EncounterHeadingView';
import type { EncounterSummaryTabView } from './EncounterSummaryTabView';
import type { EncounterTranscriptTabView } from './EncounterTranscriptTabView';
import type { EncounterVoiceTabView } from './EncounterVoiceTabView';

/** Everything the encounter sheet displays, split by section: the heading, the
 * progress line, the voice-changes banner and the three tabs. */
export class EncounterScreenView {
    public constructor(
        public readonly heading: EncounterHeadingView,
        public readonly progressLine: EncounterProgressLine | null,
        public readonly voiceChangesBanner: string | null,
        public readonly canExport: boolean,
        public readonly transcriptTab: EncounterTranscriptTabView,
        public readonly voiceTab: EncounterVoiceTabView,
        public readonly summaryTab: EncounterSummaryTabView,
    ) {}
}
