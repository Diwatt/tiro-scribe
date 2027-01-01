import type { SearchResult } from './SearchResult';

/**
 * EncounterSearchResultCollection - one encounter in the chronological reading:
 * whether chunks are indexed and every relevant passage of the encounter, best
 * first. An encounter without a relevant passage keeps its entry, never hidden.
 */
export class EncounterSearchResultCollection {
    public readonly isPresent: boolean;

    public constructor(
        public readonly encounterId: string,
        public readonly isIndexed: boolean,
        public readonly results: readonly SearchResult[],
    ) {
        this.isPresent = results.length > 0;
    }
}
