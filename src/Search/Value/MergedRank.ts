/**
 * MergedRank - one item of a merged ranking: its id and its reciprocal rank
 * score, the sum of 1 / (k + rank) over every rank list it appears in.
 */
export class MergedRank {
    public constructor(
        public readonly itemId: string,
        public readonly score: number,
    ) {}
}
