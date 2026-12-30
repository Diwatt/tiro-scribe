import type { VoiceRegistryDistribution } from '@/Pipeline';
import { VoiceComparisonVerdict } from './VoiceComparisonVerdict';
import type { VoiceIssueView } from './VoiceIssueView';
import type { VoiceMeasureValue } from './VoiceMeasureValue';
import type { VoiceSessionCurves } from './VoiceSessionCurves';

/** The encounter is measured but not compared: comparing it could show a change that is not one. */
export class NotComparableVoiceView {
    public readonly verdict = VoiceComparisonVerdict.NotComparable;

    public constructor(
        public readonly issues: readonly VoiceIssueView[],
        public readonly measures: readonly VoiceMeasureValue[],
        public readonly curves: VoiceSessionCurves,
        public readonly voiceRegistries: VoiceRegistryDistribution | null = null,
    ) {}
}
