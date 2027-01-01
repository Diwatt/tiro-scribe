import type { VoiceRegisterDistribution } from '@/Pipeline';
import { VoiceComparisonVerdict } from './VoiceComparisonVerdict';
import type { VoiceIssueView } from './VoiceIssueView';
import type { VoiceMeasureValue } from './VoiceMeasureValue';

/** The encounter is measured but not compared: comparing it could show a change that is not one. */
export class NotComparableVoiceView {
    public readonly verdict = VoiceComparisonVerdict.NotComparable;

    public constructor(
        public readonly issues: readonly VoiceIssueView[],
        public readonly explanation: string,
        public readonly measures: readonly VoiceMeasureValue[],
        public readonly voiceRegisterDistribution: VoiceRegisterDistribution | null = null,
    ) {}
}
