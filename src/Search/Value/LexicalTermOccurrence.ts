/**
 * LexicalTermOccurrence - one indexed token of a chunk as the ranker consumes
 * it: the chunk it belongs to, the token and its occurrence count.
 */
export class LexicalTermOccurrence {
    public constructor(
        public readonly chunkId: string,
        public readonly token: string,
        public readonly termCount: number,
    ) {}
}
