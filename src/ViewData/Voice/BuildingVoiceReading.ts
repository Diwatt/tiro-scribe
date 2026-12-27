import type { VoiceRegistryDistribution } from '@/Pipeline';
import type { VoiceMeasureValue } from './VoiceMeasureValue';
import type { VoiceSessionCurves } from './VoiceSessionCurves';
import { VoiceReadingVerdict } from './VoiceReadingVerdict';

/** The patient's habit is still being learned: too few comparable encounters to say what changes. */
export class BuildingVoiceReading {
    public readonly verdict = VoiceReadingVerdict.Building;

    public constructor(
        public readonly nbComparableEncounters: number,
        public readonly nbRequiredEncounters: number,
        public readonly measures: readonly VoiceMeasureValue[],
        public readonly curves: VoiceSessionCurves,
        public readonly voiceRegistries: VoiceRegistryDistribution | null = null,
    ) {}

    public getNbMissing(): number {
        return Math.max(0, this.nbRequiredEncounters - this.nbComparableEncounters);
    }
}
