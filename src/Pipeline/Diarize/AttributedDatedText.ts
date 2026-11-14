import type { DatedText } from '../Transcribe/DatedText';

/**
 * AttributedDatedText - the diarization outcome for one dated text unit: the
 * unit (bounds and text, never re-cut), the majority speaker over its
 * interval and the speaker confidence (purity of the majority × reliability
 * of the phrase speakers it overlaps).
 */
export class AttributedDatedText {
    private constructor(
        public readonly datedText: DatedText,
        public readonly speakerLabel: string,
        public readonly speakerConfidence: number,
    ) {}

    public static create(datedText: DatedText, speakerLabel: string, speakerConfidence: number): AttributedDatedText {
        return new AttributedDatedText(datedText, speakerLabel, speakerConfidence);
    }
}
