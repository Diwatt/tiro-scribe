/**
 * LexicalChunkHit - one ranked lexical search hit with whether the chunk
 * matched on exact tokens (a phonetic-only match carries false).
 */
export class LexicalChunkHit {
    public constructor(
        public readonly chunkId: string,
        public readonly hasExactMatch: boolean,
    ) {}
}
