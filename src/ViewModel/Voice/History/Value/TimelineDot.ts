import type { VoiceHistoryTone } from './VoiceHistoryTone';

/** One encounter on the timeline, all measures together. */
export class TimelineDot {
    public constructor(
        public readonly encounterId: string,
        public readonly tone: VoiceHistoryTone,
    ) {}
}
