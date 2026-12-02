/** VoiceprintVector - one normalized, projected CAM++ phrase voiceprint: a
 * fixed-width vector read component-wise, never mutated after measurement. */
export type VoiceprintVector = readonly number[];

/**
 * PhraseVoiceprint - one diarization replay phrase with its measured voice:
 * the stream bounds, the actual audio duration feeding the reliability checks
 * (distinct from the padded bounds), the speech the VAD heard inside the
 * phrase (the split's eligibility gate) and the projected CAM++ vector.
 */
export class PhraseVoiceprint {
    public constructor(
        public readonly startMs: number,
        public readonly endMs: number,
        public readonly voiceprintMs: number,
        public readonly voicedMs: number,
        public readonly vector: VoiceprintVector,
    ) {}
}
