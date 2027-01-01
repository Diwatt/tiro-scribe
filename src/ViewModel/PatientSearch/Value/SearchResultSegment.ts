/** One run of a passage quote: plain words, or a word the lexical search matched. */
export class SearchResultSegment {
    public constructor(
        public readonly text: string,
        public readonly isMatch: boolean,
    ) {}
}
