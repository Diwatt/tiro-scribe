import type { SummaryFactLine } from './SummaryFactLine';

/** The clinical summary as the fiche displays it: the themes, the cited facts
 * with their turn cue, and how far the map/reduce persisted it. */
export class EncounterSummaryDisplay {
    public constructor(
        public readonly themes: readonly string[],
        public readonly facts: readonly SummaryFactLine[],
        public readonly isComplete: boolean,
        public readonly nbBlocks: number,
    ) {}
}
