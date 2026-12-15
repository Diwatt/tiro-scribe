import type { IntensitySummary } from './IntensitySummary';
import type { PitchHistogram } from './PitchHistogram';
import type { PitchSummary } from './PitchSummary';
import type { SpeechRateSummary } from './SpeechRateSummary';

/** TurnProsody - the three J5 measure families of one attributed turn,
 * measured on the raw decrypted PCM before the audio is destroyed. */
export class TurnProsody {
    public constructor(
        public readonly pitch: PitchSummary,
        public readonly intensity: IntensitySummary,
        public readonly speechRate: SpeechRateSummary,
        public readonly pitchHistogram: PitchHistogram,
        public readonly nbSyllableNuclei: number,
    ) {}
}
