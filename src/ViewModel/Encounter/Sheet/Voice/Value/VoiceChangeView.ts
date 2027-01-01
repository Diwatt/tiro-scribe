import type { ChangeExplanationView } from './ChangeExplanationView';
import type { RecentMarksView } from './RecentMarksView';
import type { ShiftHeadingView } from './ShiftHeadingView';
import type { BeforeAfterView } from './BeforeAfterView';
import type { VoiceGapView } from './VoiceGapView';

/** One out-of-habit change as the Voice tab shows it: its words, figure, gap level and recent encounters. */
export class VoiceChangeView {
    public constructor(
        public readonly heading: ShiftHeadingView,
        public readonly figure: BeforeAfterView,
        public readonly gap: VoiceGapView,
        public readonly recent: RecentMarksView,
        public readonly explanation: ChangeExplanationView,
    ) {}
}
