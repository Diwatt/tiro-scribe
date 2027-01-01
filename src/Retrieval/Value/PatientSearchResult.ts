import type { EvolutionSearchResult } from './EvolutionSearchResult';
import type { TranscriptSearchResult } from './TranscriptSearchResult';

/**
 * PatientSearchResult - one patient search pass: the ranked passages of the
 * Passages tab and the chronological encounters of the Over time tab, both
 * built from the same filtered passages.
 */
export class PatientSearchResult {
    public constructor(
        public readonly passages: TranscriptSearchResult,
        public readonly evolution: EvolutionSearchResult,
    ) {}
}
