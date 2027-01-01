import type { TranscriptSearchHit } from './TranscriptSearchHit';

/**
 * EncounterThemePresence - one encounter in the chronological reading: whether
 * chunks are indexed and every relevant passage of the encounter, best first.
 * An encounter without a relevant passage keeps its entry, never hidden.
 */
export class EncounterThemePresence {
    public readonly isPresent: boolean;

    public constructor(
        public readonly encounterId: string,
        public readonly isIndexed: boolean,
        public readonly hits: readonly TranscriptSearchHit[],
    ) {
        this.isPresent = hits.length > 0;
    }
}
