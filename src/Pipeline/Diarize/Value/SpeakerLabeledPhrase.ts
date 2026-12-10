/**
 * SpeakerLabeledPhrase - one diarization voice job: stream bounds, speaker,
 * similarity, confidence (measured or deduced), raw Ward margin (null when
 * deduced) and voiceprintMs for the reliability check. No phrase is dropped.
 */
export class SpeakerLabeledPhrase {
    public constructor(
        public readonly startMs: number,
        public readonly endMs: number,
        public readonly speakerLabel: string,
        public readonly similarity: number,
        public readonly confidence: number,
        public readonly voiceprintMs: number,
        public readonly wardMargin = 0,
    ) {}

    /** The same phrase with a label deduced from its neighbours: no voice was
     * measured for that label, so the raw Ward margin goes with it. */
    public withDeducedSpeaker(speakerLabel: string, confidence: number): SpeakerLabeledPhrase {
        return new SpeakerLabeledPhrase(
            this.startMs,
            this.endMs,
            speakerLabel,
            this.similarity,
            confidence,
            this.voiceprintMs,
        );
    }
}
