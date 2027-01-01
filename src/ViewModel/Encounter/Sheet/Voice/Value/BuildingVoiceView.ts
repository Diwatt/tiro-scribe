import type { VoiceRegisterDistribution } from '@/Pipeline';
import type { HabitProgressView } from '@/ViewModel/Voice/History/Value/HabitProgressView';
import type { EarlierComparisonView } from './EarlierComparisonView';
import { VoiceComparisonVerdict } from './VoiceComparisonVerdict';
import type { VoiceHeadline } from './VoiceHeadline';
import type { VoiceMeasureValue } from './VoiceMeasureValue';

/** The patient's habit is still being learned: the encounter reads next to the earlier ones, when enough of them count. */
export class BuildingVoiceView {
    public readonly verdict = VoiceComparisonVerdict.Building;

    public constructor(
        public readonly progress: HabitProgressView,
        /** What the headline compares with, or null while there is nothing to compare. */
        public readonly context: string | null,
        public readonly headline: VoiceHeadline,
        public readonly earlier: EarlierComparisonView,
        public readonly measures: readonly VoiceMeasureValue[],
        public readonly footnote: string | null = null,
        public readonly voiceRegisterDistribution: VoiceRegisterDistribution | null = null,
    ) {}
}
