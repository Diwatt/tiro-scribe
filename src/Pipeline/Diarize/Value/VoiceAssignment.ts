/**
 * VoiceAssignment - how one phrase landed in the encounter's voice split: the
 * voice it joined (0 or 1), its cosine similarity to that voice's centroid
 * and the margin-derived confidence of the assignment (1 when the encounter
 * carries a single voice, a sigmoid of the win margin otherwise).
 */
export class VoiceAssignment {
    public constructor(
        public readonly voiceIndex: number,
        public readonly similarity: number,
        public readonly confidence: number,
    ) {}
}
