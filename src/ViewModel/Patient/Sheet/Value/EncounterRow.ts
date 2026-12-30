/** A past encounter in a patient sheet. */
export class EncounterRow {
    public constructor(
        public readonly id: string,
        public readonly date: string,
        public readonly meta: string,
        public readonly excerpt: string,
        public readonly hasNote: boolean = false,
        public readonly isReadable: boolean = true,
    ) {}
}
