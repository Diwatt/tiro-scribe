/** Something said in the encounter: its topic, its exact words and when it was said. */
export class SaidQuote {
    public constructor(
        public readonly topic: string,
        public readonly text: string,
        public readonly startMs: number,
    ) {}
}
