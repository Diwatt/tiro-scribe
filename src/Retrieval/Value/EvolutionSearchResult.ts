import type { EncounterThemePresence } from './EncounterThemePresence';

/**
 * EvolutionSearchResult - the chronological theme presence of every encounter
 * of one patient with the indexed and total encounter counters the UI shows
 * before any comparison ("9 of 12 encounters ready").
 */
export class EvolutionSearchResult {
    public constructor(
        public readonly encounters: readonly EncounterThemePresence[],
        public readonly indexedEncounterCount: number,
        public readonly totalEncounterCount: number,
    ) {}
}
