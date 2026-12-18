import type { IntensitySummary } from './IntensitySummary';
import type { PitchHistogram } from './PitchHistogram';
import type { PitchSummary } from './PitchSummary';
import type { SpeechRateSummary } from './SpeechRateSummary';

/**
 * SpeechTurnProsody - the prosody measured on one attributed SpeechTurn from
 * its raw PCM before the audio is destroyed: pitch, intensity, speech rate,
 * pitch histogram and syllable count.
 */
export class SpeechTurnProsody {
    public constructor(
        public readonly pitch: PitchSummary,
        public readonly intensity: IntensitySummary,
        public readonly speechRate: SpeechRateSummary,
        public readonly pitchHistogram: PitchHistogram,
        public readonly nbSyllables: number,
        public readonly highFrequencyEnergyRatioDb: number | null,
        public readonly voicePeriodicityDb: number | null,
    ) {}
}
