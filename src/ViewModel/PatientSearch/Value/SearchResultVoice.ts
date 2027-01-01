/** The words of one voice inside a passage. */
export class SearchResultVoice {
    public constructor(
        public readonly speakerLabel: string,
        public readonly text: string,
    ) {}
}
