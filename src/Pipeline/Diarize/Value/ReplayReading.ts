import type { PhraseVoiceprint } from './PhraseVoiceprint';
import type { SpeakerTimeline } from './SpeakerTimeline';
import type { VoiceSplit } from './VoiceSplit';

/**
 * ReplayReading - what one diarization replay read: the timeline it built,
 * the voiceprints it measured, the encounter's own voice split and the label
 * each voice carries.
 */
export class ReplayReading {
    public constructor(
        public readonly timeline: SpeakerTimeline,
        public readonly voiceprints: readonly PhraseVoiceprint[],
        public readonly split: VoiceSplit,
        public readonly voiceLabels: readonly string[],
    ) {}
}
