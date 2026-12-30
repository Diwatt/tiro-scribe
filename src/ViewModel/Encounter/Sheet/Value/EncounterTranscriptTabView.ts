import type { SpeakerTalkTimeline } from '@/ViewModel/Encounter/Sheet/Value/SpeakerTalkTimeline';
import type { TranscriptLine } from '@/ViewModel/Encounter/Sheet/Value/TranscriptLine';

/** The encounter sheet's transcript tab: the lines with their timing cues,
 * the speaker timeline and the line the passage focuses on. */
export class EncounterTranscriptTabView {
    public constructor(
        public readonly lines: readonly TranscriptLine[],
        public readonly timeline: SpeakerTalkTimeline,
        public readonly timingNote: string | null,
        public readonly focusLineId: string | null,
    ) {}
}
