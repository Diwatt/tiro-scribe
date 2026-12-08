import type { PhraseVoiceprint } from './PhraseVoiceprint';
import type { SpeakerTimeline } from './SpeakerTimeline';
import type { VoiceSplit } from './VoiceSplit';

/**
 * SpeakerReplay - the outcome of one diarization replay: the timeline it
 * built, the voiceprints it measured, the encounter's own voice split and
 * the label each voice carries.
 */
export class SpeakerReplay {
    public constructor(
        public readonly timeline: SpeakerTimeline,
        public readonly voiceprints: readonly PhraseVoiceprint[],
        public readonly split: VoiceSplit,
        public readonly voiceLabels: readonly string[],
    ) {}
}
