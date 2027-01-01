/**
 * SearchResultScore - how a retrieved passage scored: whether the lexical path
 * matched an exact token (the UI exact-word badge), the raw dense cosine and
 * the reciprocal rank fusion score (null when the caller did not fuse).
 */
export class SearchResultScore {
    public constructor(
        public readonly isExactMatch: boolean,
        public readonly denseSimilarity: number,
        public readonly rrfScore: number | null,
    ) {}
}
