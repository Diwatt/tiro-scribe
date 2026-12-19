import type { EncounterComparabilityIssue, VoiceRegistryDistribution } from '@/Pipeline';
import type { VoiceMeasureValue } from './VoiceMeasureValue';
import { VoiceReadingVerdict } from './VoiceReadingVerdict';
import type { VoiceSessionCurves } from './VoiceSessionCurves';

/** The encounter is measured but not compared: comparing it could show a change that is not one. */
export class NotComparableVoiceReading {
    public readonly verdict = VoiceReadingVerdict.NotComparable;

    public constructor(
        public readonly issues: readonly EncounterComparabilityIssue[],
        public readonly measures: readonly VoiceMeasureValue[],
        public readonly curves: VoiceSessionCurves,
        public readonly voiceRegistries: VoiceRegistryDistribution | null = null,
    ) {}
}
