import type { ProgressLine } from '@/ViewModel/Encounter/Sheet/Value/ProgressLine';
import type { HeadingView } from './HeadingView';
import type { SummaryTabView } from './SummaryTabView';
import type { TranscriptTabView } from './TranscriptTabView';
import type { VoiceTabView } from './VoiceTabView';

/** Everything the encounter sheet displays, split by section: the heading, the
 * progress line, the voice-changes banner and the three tabs. */
export class EncounterSheetView {
    public constructor(
        public readonly heading: HeadingView,
        public readonly progressLine: ProgressLine | null,
        public readonly voiceChangesBanner: string | null,
        public readonly canExport: boolean,
        public readonly transcriptTab: TranscriptTabView,
        public readonly voiceTab: VoiceTabView,
        public readonly summaryTab: SummaryTabView,
    ) {}
}
