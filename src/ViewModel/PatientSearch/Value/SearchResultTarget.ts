/** Where a passage sits: the chunk it was cut from, the encounter it belongs to
 * and the moment it starts in that encounter's audio. */
export class SearchResultTarget {
    public constructor(
        public readonly chunkId: string,
        public readonly encounterId: string,
        public readonly startMs: number,
    ) {}
}
