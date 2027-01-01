/**
 * VoicingThreshold - the speech-probability band of the cut: a frame reads
 * voiced above voicedThreshold and silent below silenceThreshold, and the
 * energy split penalizes a voiced frame when ranking the cut candidates.
 */
export class VoicingThreshold {
    public constructor(
        public readonly voicedThreshold: number,
        public readonly silenceThreshold: number,
        public readonly voicedEnergyPenalty: number,
    ) {}
}
