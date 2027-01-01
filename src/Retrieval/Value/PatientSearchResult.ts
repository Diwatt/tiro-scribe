import type { EvolutionSearchResult } from './EvolutionSearchResult';
import type { PassageCollection } from './PassageCollection';

/**
 * PatientSearchResult - one patient search pass: the ranked passages of the
 * Passages tab and the chronological encounters of the Over time tab, both
 * built from the same filtered passages.
 */
export class PatientSearchResult {
    public constructor(
        public readonly passages: PassageCollection,
        public readonly evolution: EvolutionSearchResult,
    ) {}
}
