/** A past encounter in a patient sheet. */
export class EncounterRow {
    private constructor(
        public readonly id: string,
        public readonly date: string,
        public readonly meta: string,
        public readonly excerpt: string,
        public readonly hasNote: boolean,
    ) {}

    public static create(id: string, date: string, meta: string, excerpt: string, hasNote = false): EncounterRow {
        return new EncounterRow(id, date, meta, excerpt, hasNote);
    }
}
