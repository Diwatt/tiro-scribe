import type { TimedText } from '@/InferenceModel/Asr';

/**
 * SpeakerLabeledText - the diarization outcome for one timed text job: the
 * job (bounds and text, never re-cut), the majority speaker over its
 * interval and the speaker confidence (purity of the majority × reliability
 * of the phrase speakers it overlaps).
 */
export class SpeakerLabeledText {
    public constructor(
        public readonly timedText: TimedText,
        public readonly speakerLabel: string,
        public readonly speakerConfidence: number,
    ) {}
}
