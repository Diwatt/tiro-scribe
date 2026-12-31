/** The notes screen around the free text: which encounter, whether it is saved, and the footnote. */
export class DraftView {
    public constructor(
        public readonly subtitle: string,
        public readonly savedLabel: string,
        public readonly footnote: string,
        public readonly isSample: boolean,
    ) {}
}
