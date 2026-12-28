/**
 * SearchTermCount - one normalized token of a chunk with its phonetic code and
 * occurrence count.
 */
export class SearchTermCount {
    public constructor(
        public readonly token: string,
        public readonly phoneticCode: string,
        public readonly termCount: number,
    ) {}
}
