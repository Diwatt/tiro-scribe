import type { TranscriptSearchHit } from './TranscriptSearchHit';

/**
 * EncounterThemePresence - one encounter in a thematic evolution search: whether
 * chunks are indexed, the best dense cosine against the query, whether the
 * theme is present above the threshold, the best passage and how many passages
 * clear the threshold. An absent encounter keeps its entry, never hidden.
 */
export class EncounterThemePresence {
    public constructor(
        public readonly encounterId: string,
        public readonly isIndexed: boolean,
        public readonly maxDenseSimilarity: number,
        public readonly isPresent: boolean,
        public readonly bestHit: TranscriptSearchHit | null,
        public readonly nbPassagesAboveThreshold: number,
    ) {}
}
