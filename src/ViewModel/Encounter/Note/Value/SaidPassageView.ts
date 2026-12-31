/** One passage said in the encounter and absent from the notes, with its quote and time. */
export class SaidPassageView {
    public constructor(
        public readonly topic: string,
        public readonly timecode: string,
        public readonly quote: string,
        public readonly startMs: number,
        public readonly isAdded: boolean,
    ) {}
}
