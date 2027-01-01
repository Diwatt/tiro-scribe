import type { EncounterPassageCollection } from './EncounterPassageCollection';

/**
 * EvolutionSearchResult - the chronological theme presence of every encounter
 * of one patient with the indexed and total encounter counters the UI shows
 * before any comparison ("9 of 12 encounters ready").
 */
export class EvolutionSearchResult {
    public constructor(
        public readonly encounters: readonly EncounterPassageCollection[],
        public readonly indexedEncounterCount: number,
        public readonly totalEncounterCount: number,
    ) {}
}
