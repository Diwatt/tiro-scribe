import type { SearchResultProvenance } from './SearchResultProvenance';
import type { SearchResultScore } from './SearchResultScore';

/**
 * SearchResult - one ranked passage with the provenance of its chunk, the patient
 * it belongs to, the quoted text, its speaker and its score.
 */
export class SearchResult {
    public constructor(
        public readonly provenance: SearchResultProvenance,
        public readonly patientId: string | null,
        public readonly text: string,
        public readonly speakerLabel: string,
        public readonly score: SearchResultScore,
    ) {}
}
