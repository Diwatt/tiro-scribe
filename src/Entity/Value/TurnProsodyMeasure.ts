import type { IntensityMeasure } from './IntensityMeasure';
import type { PitchMeasure } from './PitchMeasure';
import type { SpeechRateMeasure } from './SpeechRateMeasure';
import type { VoicedFrameShare } from './VoicedFrameShare';
import type { VoiceQuality } from './VoiceQuality';

/** The acoustic markers measured on one turn before they are persisted in a TurnProsodyRecord row. */
export class TurnProsodyMeasure {
    public constructor(
        public readonly coverage: VoicedFrameShare,
        public readonly pitch: PitchMeasure,
        public readonly intensity: IntensityMeasure,
        public readonly speechRate: SpeechRateMeasure,
        public readonly voiceQuality: VoiceQuality,
    ) {}
}
