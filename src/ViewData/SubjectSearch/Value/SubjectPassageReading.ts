/** One dated passage card: its encounter target, quote, speaker, badge and
 * the navigation start used by the open-in-encounter action. */
export class SubjectPassageReading {
    public constructor(
        public readonly chunkId: string,
        public readonly encounterId: string,
        public readonly startMs: number,
        public readonly dateLabel: string,
        public readonly speakerLabel: string,
        public readonly quote: string,
        public readonly timestampLabel: string,
        public readonly badgeLabel: string,
        public readonly isExactMatch: boolean,
        public readonly openLabel: string,
    ) {}
}
