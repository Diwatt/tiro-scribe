/**
 * VoiceRegistryUnitInput - the per-turn facts one registry decision reads:
 * phonation time and syllable count for tempo, pause durations for the cuts,
 * pitch variation for modulation, voice periodicity for the regularity badge.
 */
export class VoiceRegistryUnitInput {
    public constructor(
        public readonly phonationMs: number,
        public readonly nbSyllables: number | null,
        public readonly pauseDurationsMs: readonly number[],
        public readonly pitchVariabilitySt: number | null,
        public readonly voicePeriodicityDb: number | null,
    ) {}

    public getArticulationRate(): number | null {
        if (this.nbSyllables === null || this.phonationMs <= 0) {
            return null;
        }

        return this.nbSyllables / (this.phonationMs / 1000);
    }
}
