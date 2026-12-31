import type { VoiceRegisterDistribution } from '@/Pipeline';
import type { MeasureScaleView } from './MeasureScaleView';
import type { SetAsideView } from './SetAsideView';
import { VoiceComparisonVerdict } from './VoiceComparisonVerdict';
import type { VoiceMeasureValue } from './VoiceMeasureValue';

/** The patient's habit is still being learned: too few comparable encounters to say what changes. */
export class BuildingVoiceView {
    public readonly verdict = VoiceComparisonVerdict.Building;

    public constructor(
        public readonly nbComparableEncounters: number,
        public readonly nbRequiredEncounters: number,
        public readonly progressLabel: string,
        public readonly body: string,
        public readonly measures: readonly VoiceMeasureValue[],
        public readonly scales: readonly MeasureScaleView[] = [],
        public readonly previousLabel = '',
        public readonly setAside: SetAsideView | null = null,
        public readonly voiceRegistries: VoiceRegisterDistribution | null = null,
    ) {}
}
