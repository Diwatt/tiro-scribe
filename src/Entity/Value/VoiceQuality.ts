/**
 * VoiceQuality - the spectral balance of a turn in decibels: energy above
 * 1 kHz over energy below it, and how periodic the voice is.
 */
export class VoiceQuality {
    public constructor(
        public readonly highFrequencyEnergyRatioDb: number | null,
        public readonly voicePeriodicityDb: number | null,
    ) {}
}
