import type { EncounterComparabilityIssue, VoiceRegistryDistribution } from '@/Pipeline';
import type { VoiceMeasureValue } from './VoiceMeasureValue';
import { VoiceTabVerdict } from './VoiceTabVerdict';
import type { VoiceSessionCurves } from './VoiceSessionCurves';

/** The encounter is measured but not compared: comparing it could show a change that is not one. */
export class NotComparableVoiceView {
    public readonly verdict = VoiceTabVerdict.NotComparable;

    public constructor(
        public readonly issues: readonly EncounterComparabilityIssue[],
        public readonly measures: readonly VoiceMeasureValue[],
        public readonly curves: VoiceSessionCurves,
        public readonly voiceRegistries: VoiceRegistryDistribution | null = null,
    ) {}
}
