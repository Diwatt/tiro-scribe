import type { EncounterThemePresence } from './EncounterThemePresence';
import type { TranscriptSearchHit } from './TranscriptSearchHit';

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

    /** Aligns the evolution on the ranked passages, so an encounter listed there is never read as absent. */
    public withHits(hits: readonly TranscriptSearchHit[]): EvolutionSearchResult {
        return new EvolutionSearchResult(
            this.encounters.map((presence) =>
                presence.withHits(hits.filter((hit) => hit.encounterId === presence.encounterId)),
            ),
            this.indexedEncounterCount,
            this.totalEncounterCount,
        );
    }
}
