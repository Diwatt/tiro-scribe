/** The clinical summary as the fiche displays it: its paragraphs, and how far
 * the map/merge persisted it. */
export class EncounterSummaryDisplay {
    public constructor(
        public readonly paragraphs: readonly string[],
        public readonly isComplete: boolean,
        public readonly nbBlocks: number,
    ) {}
}
