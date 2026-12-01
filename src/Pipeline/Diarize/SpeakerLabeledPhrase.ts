/**
 * SpeakerLabeledPhrase - one diarization voice job: the stream bounds of an
 * audio phrase, its determined speaker, the voice similarity behind the
 * assignment, the speaker confidence (the margin-derived confidence of the
 * in-session voice split for a measured phrase, the policy's deducedConfidence
 * when the label was deduced from the neighboring phrases) and voiceprintMs — the phrase's actual audio duration feeding the
 * reliability check, distinct from the padded bounds. Consecutive phrase
 * speakers tile the voiced stream; none is ever dropped.
 */
export class SpeakerLabeledPhrase {
    public constructor(
        public readonly startMs: number,
        public readonly endMs: number,
        public readonly speakerLabel: string,
        public readonly similarity: number,
        public readonly confidence: number,
        public readonly voiceprintMs: number,
    ) {}
}
