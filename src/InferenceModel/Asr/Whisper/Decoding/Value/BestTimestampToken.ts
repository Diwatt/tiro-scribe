/**
 * BestTimestampToken – What reading the allowed timestamp tokens measured:
 * the best timestamp token and the combined score of the whole range.
 */
export class BestTimestampToken {
    public constructor(
        public readonly bestTimestampTokenId: number,
        public readonly bestTimestampTokenScore: number,
        public readonly combinedTimestampScore: number,
    ) {}
}
