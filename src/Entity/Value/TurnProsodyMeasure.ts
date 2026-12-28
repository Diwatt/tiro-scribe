/** The acoustic markers measured on one turn before they are persisted in a TurnProsodyMetrics row. */
export class TurnProsodyMeasure {
    public constructor(
        public readonly nbFrames: number,
        public readonly voicedRatio: number,
        public readonly medianPitchHz: number,
        public readonly pitchDispersionSemitones: number,
        public readonly averageIntensityDbfs: number,
        public readonly intensityDispersionDb: number,
        public readonly speakingRateWordsPerMinute: number,
        public readonly nbSyllables: number,
        public readonly pitchHistogram: readonly number[],
        public readonly highFrequencyEnergyRatioDb: number | null,
        public readonly voicePeriodicityDb: number | null,
    ) {}
}
