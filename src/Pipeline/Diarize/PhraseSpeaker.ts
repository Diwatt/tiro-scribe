/**
 * PhraseSpeaker - one diarization voice unit: the stream bounds of an
 * audio phrase, its decided speaker, the CAM++ similarity behind the decision,
 * the speaker confidence (SpeakerTimeline.MEASURED_CONFIDENCE for a measured
 * phrase, SpeakerTimeline.DEDUCED_CONFIDENCE when the label was deduced from
 * the neighboring phrases) and voiceprintMs — the phrase's actual audio
 * duration feeding the reliability check, distinct from the padded bounds.
 * Consecutive phrase speakers tile the voiced stream; none is ever dropped.
 */
export class PhraseSpeaker {
    private constructor(
        public readonly startMs: number,
        public readonly endMs: number,
        public readonly speakerLabel: string,
        public readonly similarity: number,
        public readonly confidence: number,
        public readonly voiceprintMs: number,
    ) {}

    public static create(
        startMs: number,
        endMs: number,
        speakerLabel: string,
        similarity: number,
        confidence: number,
        voiceprintMs: number,
    ): PhraseSpeaker {
        return new PhraseSpeaker(startMs, endMs, speakerLabel, similarity, confidence, voiceprintMs);
    }
}
