/**
 * TranscriptSearchHit - one ranked passage with its provenance: the raw dense
 * cosine, the reciprocal rank fusion score (null when the caller did not fuse)
 * and whether the lexical path matched an exact token (the UI exact-word badge).
 */
export class TranscriptSearchHit {
    public constructor(
        public readonly chunkId: string,
        public readonly encounterId: string,
        public readonly patientId: string | null,
        public readonly startMs: number,
        public readonly endMs: number,
        public readonly text: string,
        public readonly speakerLabel: string,
        public readonly isExactMatch: boolean,
        public readonly denseSimilarity: number,
        public readonly rrfScore: number | null,
    ) {}
}
