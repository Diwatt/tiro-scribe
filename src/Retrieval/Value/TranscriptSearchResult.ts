import type { TranscriptSearchHit } from './TranscriptSearchHit';

/**
 * TranscriptSearchResult - the top-k fused passages of one search with the
 * total passage and encounter counts of the searched scope, counted in code.
 */
export class TranscriptSearchResult {
    public constructor(
        public readonly hits: readonly TranscriptSearchHit[],
        public readonly totalPassageCount: number,
        public readonly totalEncounterCount: number,
    ) {}
}
