/** What one encounter export wrote, and how much it carried. */
export class EncounterExportResult {
    public constructor(
        public readonly filePath: string,
        public readonly nbEncounters: number,
        public readonly nbPhrases: number,
        public readonly nbStatements: number,
    ) {}

    public getSummary(): string {
        return `${this.nbEncounters} encounter(s), ${this.nbPhrases} phrase(s), ${this.nbStatements} statement(s) -> ${this.filePath}`;
    }
}
