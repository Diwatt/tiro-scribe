/** One titled part of an exported encounter document. */
export class EncounterDocumentSection {
    public constructor(
        public readonly title: string,
        public readonly body: string,
    ) {}
}
