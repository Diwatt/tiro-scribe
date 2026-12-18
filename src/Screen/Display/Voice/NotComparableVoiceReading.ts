import type { VoiceComparabilityIssue } from './VoiceComparabilityIssue';
import type { VoiceRegistryDistribution } from '@/Pipeline';
import type { VoiceMeasureValue } from './VoiceMeasureValue';
import type { VoiceSessionCurves } from './VoiceSessionCurves';
import { VoiceReadingVerdict } from './VoiceReadingVerdict';

/** The encounter is measured but not compared: comparing it could show a change that is not one. */
export class NotComparableVoiceReading {
    public readonly verdict = VoiceReadingVerdict.NotComparable;

    public constructor(
        public readonly issues: readonly VoiceComparabilityIssue[],
        public readonly measures: readonly VoiceMeasureValue[],
        public readonly curves: VoiceSessionCurves,
        public readonly voiceRegistries: VoiceRegistryDistribution | null = null,
    ) {}
}
