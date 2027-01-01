import type { SearchResult } from './SearchResult';

/**
 * SearchResultCollection - the top-k fused passages of one search with the total
 * passage and encounter counts of the searched scope, counted in code.
 */
export class SearchResultCollection {
    public constructor(
        public readonly results: readonly SearchResult[],
        public readonly totalPassageCount: number,
        public readonly totalEncounterCount: number,
    ) {}
}
