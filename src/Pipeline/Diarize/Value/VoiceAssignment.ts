/**
 * VoiceAssignment - how one phrase landed in the encounter's voice split: the
 * voice it joined, its cosine similarity to that centroid, the margin-derived
 * confidence (1 for a single voice, a sigmoid of the win margin otherwise)
 * and the raw margin behind it.
 */
export class VoiceAssignment {
    public constructor(
        public readonly voiceIndex: number,
        public readonly similarity: number,
        public readonly confidence: number,
        public readonly margin: number,
    ) {}
}
