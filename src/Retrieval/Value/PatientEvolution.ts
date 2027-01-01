import type { EncounterSearchResultCollection } from './EncounterSearchResultCollection';

/**
 * PatientEvolution - the chronological theme presence of every encounter
 * of one patient with the indexed and total encounter counters the UI shows
 * before any comparison ("9 of 12 encounters ready").
 */
export class PatientEvolution {
    public constructor(
        public readonly encounters: readonly EncounterSearchResultCollection[],
        public readonly indexedEncounterCount: number,
        public readonly totalEncounterCount: number,
    ) {}
}
