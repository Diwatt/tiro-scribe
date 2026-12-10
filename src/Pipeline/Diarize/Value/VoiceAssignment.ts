/**
 * VoiceAssignment - how one phrase landed in the encounter's voice split: the
 * voice it joined (0 or 1), its cosine similarity to that voice's centroid,
 * the margin-derived confidence of the assignment (1 when the encounter
 * carries a single voice, a sigmoid of the win margin otherwise) and the raw
 * win margin behind it (0 when there was no contest).
 */
export class VoiceAssignment {
    public constructor(
        public readonly voiceIndex: number,
        public readonly similarity: number,
        public readonly confidence: number,
        public readonly margin: number,
    ) {}
}
