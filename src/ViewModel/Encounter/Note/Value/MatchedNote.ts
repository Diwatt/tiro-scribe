/** A line of the notes with the words of the encounter that say the same thing. */
export class MatchedNote {
    public constructor(
        public readonly note: string,
        public readonly text: string,
        public readonly startMs: number,
    ) {}
}
