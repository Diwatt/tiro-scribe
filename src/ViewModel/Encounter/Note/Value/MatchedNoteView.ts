/** One line of the notes found in the encounter, with the time and words that match. */
export class MatchedNoteView {
    public constructor(
        public readonly note: string,
        public readonly detail: string,
    ) {}
}
