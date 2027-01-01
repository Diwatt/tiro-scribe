import type { Passage } from './Passage';

/**
 * EncounterPassageCollection - one encounter in the chronological reading:
 * whether chunks are indexed and every relevant passage of the encounter, best
 * first. An encounter without a relevant passage keeps its entry, never hidden.
 */
export class EncounterPassageCollection {
    public readonly isPresent: boolean;

    public constructor(
        public readonly encounterId: string,
        public readonly isIndexed: boolean,
        public readonly hits: readonly Passage[],
    ) {
        this.isPresent = hits.length > 0;
    }
}
