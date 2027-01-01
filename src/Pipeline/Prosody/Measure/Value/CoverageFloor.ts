/**
 * CoverageFloor - the floors a reading must clear to count as an encounter
 * measure: the speaker attribution confidence, the voiced share of the measured
 * frames, the share of subject turns measured and the voiced speech in total.
 */
export class CoverageFloor {
    public constructor(
        public readonly minSpeakerConfidence: number,
        public readonly minVoicedRatio: number,
        public readonly minMeasuredTurnRatio: number,
        public readonly minVoicedMs: number,
    ) {}
}
