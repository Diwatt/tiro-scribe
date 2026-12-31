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

    /** Joins the ranked hits of this encounter: a passage found by its words
     * makes the theme present even below the dense threshold. */
    public withHits(hits: readonly TranscriptSearchHit[]): EncounterThemePresence {
        const closestHit = hits[0];
        if (closestHit === undefined) {
            return this;
        }

        return new EncounterThemePresence(
            this.encounterId,
            true,
            this.maxDenseSimilarity,
            true,
            closestHit,
            Math.max(this.nbPassagesAboveThreshold, hits.length),
        );
    }
}
