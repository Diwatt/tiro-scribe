import type { PhraseVoiceprint } from './PhraseVoiceprint';
import type { SpeakerTimeline } from './SpeakerTimeline';
import type { TherapistNamingDecision } from './TherapistNamingDecision';
import type { VoiceSplit } from './VoiceSplit';

/**
 * ReplayReading - what one diarization replay read: the timeline it built,
 * the voiceprints it measured, the encounter's own voice split, the label
 * each voice carries and the naming verdict behind those labels.
 */
export class ReplayReading {
    public constructor(
        public readonly timeline: SpeakerTimeline,
        public readonly voiceprints: readonly PhraseVoiceprint[],
        public readonly split: VoiceSplit,
        public readonly voiceLabels: readonly string[],
        public readonly namingDecision: TherapistNamingDecision,
    ) {}
}
