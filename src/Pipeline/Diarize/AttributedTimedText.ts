import type { TimedText } from '@/InferenceModel/Asr';

/**
 * AttributedTimedText - the diarization outcome for one timed text unit: the
 * unit (bounds and text, never re-cut), the majority speaker over its
 * interval and the speaker confidence (purity of the majority × reliability
 * of the phrase speakers it overlaps).
 */
export class AttributedTimedText {
    public constructor(
        public readonly timedText: TimedText,
        public readonly speakerLabel: string,
        public readonly speakerConfidence: number,
    ) {}
}
