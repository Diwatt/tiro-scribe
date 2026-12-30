/** Output format of an exported encounter document. */
export enum EncounterExportFormat {
    Pdf = 'pdf',
    Text = 'text',
}

/** What the exported document carries and how it is formatted. */
export class EncounterExportOptions {
    public constructor(
        public readonly format: EncounterExportFormat,
        public readonly hasTranscript: boolean,
        public readonly hasSummary: boolean,
        public readonly hasMetadata: boolean,
    ) {}

    public hasSelection(): boolean {
        return this.hasTranscript || this.hasSummary || this.hasMetadata;
    }

    public getFileExtension(): string {
        return this.format === EncounterExportFormat.Pdf ? 'pdf' : 'txt';
    }
}
