import type { DatedText } from '@/InferenceModel/Asr';

/**
 * AttributedDatedText - the diarization outcome for one dated text unit: the
 * unit (bounds and text, never re-cut), the majority speaker over its
 * interval and the speaker confidence (purity of the majority × reliability
 * of the phrase speakers it overlaps).
 */
export class AttributedDatedText {
    public constructor(
        public readonly datedText: DatedText,
        public readonly speakerLabel: string,
        public readonly speakerConfidence: number,
    ) {}
}
