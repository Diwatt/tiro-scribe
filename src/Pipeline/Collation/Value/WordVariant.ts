/** WordVariant - one track's spelling of a word, tagged with the source that wrote it. */
export class WordVariant {
    public constructor(
        public readonly sourceId: string,
        public readonly text: string,
    ) {}
}
