/**
 * BestTextToken – What reading the allowed text tokens measured: the best
 * score before any token is excluded, and the best token that may be picked.
 */
export class BestTextToken {
    public constructor(
        public readonly bestRawTextScore: number,
        public readonly bestTextTokenId: number,
        public readonly bestTextTokenScore: number,
    ) {}
}
