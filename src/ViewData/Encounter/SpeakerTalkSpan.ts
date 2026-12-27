import type { Speaker } from '@/Components/Primitives';

/** One run of consecutive turns of one speaker, positioned on the encounter
 * time base. Silence inside a run stays painted: the bar reads runs, not
 * gaps. */
export class SpeakerTalkSpan {
    public constructor(
        public readonly speaker: Speaker,
        public readonly startMs: number,
        public readonly endMs: number,
    ) {}
}
