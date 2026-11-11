import type { AudioSegment } from './AudioSegment';

/**
 * ClassifiedSegment - one VAD segment attributed to a speaker: the decided
 * label plus the calibration diagnostics (similarity against the enrolled
 * therapist biocode, similarity to the encounter's first classified segment).
 */
export class ClassifiedSegment {
    private constructor(
        public readonly segment: AudioSegment,
        public readonly speakerLabel: string,
        public readonly similarity: number,
        public readonly segmentSelfSimilarity: number,
    ) {}

    public static create(
        segment: AudioSegment,
        speakerLabel: string,
        similarity: number,
        segmentSelfSimilarity: number,
    ): ClassifiedSegment {
        return new ClassifiedSegment(segment, speakerLabel, similarity, segmentSelfSimilarity);
    }
}
