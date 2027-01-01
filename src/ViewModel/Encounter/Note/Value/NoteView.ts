/** The notes screen around the free text: which encounter, and whether the comparison is offered. */
export class NoteView {
    public constructor(
        public readonly subtitle: string,
        public readonly hasComparison: boolean,
    ) {}
}
