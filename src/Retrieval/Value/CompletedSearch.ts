import type { PatientEvolution } from './PatientEvolution';
import type { SearchResultCollection } from './SearchResultCollection';

/**
 * CompletedSearch - one patient search pass: the ranked passages of the
 * Passages tab and the chronological encounters of the Over time tab, both
 * built from the same filtered passages.
 */
export class CompletedSearch {
    public constructor(
        public readonly passages: SearchResultCollection,
        public readonly evolution: PatientEvolution,
    ) {}
}
