import type { VoiceRegisterDistribution } from '@/Pipeline';
import type { VoiceMeasureValue } from './VoiceMeasureValue';
import type { VoiceCurveSet } from './VoiceCurveSet';
import { VoiceComparisonVerdict } from './VoiceComparisonVerdict';

/** The patient's habit is still being learned: too few comparable encounters to say what changes. */
export class BuildingVoiceView {
    public readonly verdict = VoiceComparisonVerdict.Building;

    public constructor(
        public readonly nbComparableEncounters: number,
        public readonly nbRequiredEncounters: number,
        public readonly measures: readonly VoiceMeasureValue[],
        public readonly curves: VoiceCurveSet,
        public readonly voiceRegistries: VoiceRegisterDistribution | null = null,
    ) {}

    public getNbMissing(): number {
        return Math.max(0, this.nbRequiredEncounters - this.nbComparableEncounters);
    }
}
