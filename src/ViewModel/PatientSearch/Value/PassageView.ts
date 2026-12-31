/** One dated passage card: its encounter target, quote, speaker, badge and
 * the open action. The speaker is null when the quote names several voices. */
export class PassageView {
    /** A longer quote is cut there until the reader asks for the rest. */
    public static readonly NB_COLLAPSED_LINES = 4;

    public constructor(
        public readonly chunkId: string,
        public readonly encounterId: string,
        public readonly startMs: number,
        public readonly dateLabel: string,
        public readonly speakerLabel: string | null,
        public readonly quote: string,
        public readonly badgeLabel: string,
        public readonly isExactMatch: boolean,
        public readonly openLabel: string,
    ) {}
}
