/**
 * LexicalChunkScore - the score of one chunk for a lexical query, with whether
 * at least one exact token matched.
 */
export class LexicalChunkScore {
    public constructor(
        public readonly chunkId: string,
        public readonly score: number,
        public readonly hasExactMatch: boolean,
    ) {}
}
