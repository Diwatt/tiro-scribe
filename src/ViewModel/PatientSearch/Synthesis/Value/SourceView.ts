/** One numbered source: it opens the passage at its time, or the summary of the encounter. */
export class SourceView {
    public constructor(
        public readonly number: number,
        public readonly dateLabel: string,
        public readonly placeLabel: string,
        public readonly encounterId: string,
        public readonly startMs: number | null,
    ) {}
}
