import type { ProsodyMeasureKind, RecentMark } from '@/Pipeline';
import type { MomentTimelineView } from './MomentTimelineView';
import type { VoiceFigureView } from './VoiceFigureView';
import type { VoiceGapView } from './VoiceGapView';
import type { VoiceTechnicalRow } from './VoiceTechnicalRow';

/** One out-of-habit change as the Voice tab shows it: its words, figure, gap level and recent encounters. */
export class VoiceChangeView {
    public constructor(
        public readonly kind: ProsodyMeasureKind,
        public readonly title: string,
        public readonly since: string,
        public readonly figure: VoiceFigureView,
        public readonly gap: VoiceGapView,
        public readonly definition: string,
        public readonly todaySentence: string,
        public readonly recent: readonly RecentMark[],
        public readonly recentSince: string,
        public readonly recentLabel: string,
        public readonly technicalRows: readonly VoiceTechnicalRow[],
        public readonly moments: MomentTimelineView | null = null,
    ) {}
}
