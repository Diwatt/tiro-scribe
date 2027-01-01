/** One non-blank piece of a segmented wording: a word, or the sign next to it. */
export class QuotePiece {
    public constructor(
        public readonly start: number,
        public readonly end: number,
        public readonly isWord: boolean,
    ) {}
}
