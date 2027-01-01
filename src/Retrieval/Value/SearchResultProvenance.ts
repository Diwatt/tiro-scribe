/**
 * SearchResultProvenance - where a retrieved passage comes from: its chunk, the
 * encounter that holds it and its time span inside that encounter.
 */
export class SearchResultProvenance {
    public constructor(
        public readonly chunkId: string,
        public readonly encounterId: string,
        public readonly startMs: number,
        public readonly endMs: number,
    ) {}
}
