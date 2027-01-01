import type { PassageProvenance } from './PassageProvenance';
import type { PassageScore } from './PassageScore';

/**
 * Passage - one ranked passage with the provenance of its chunk, the patient
 * it belongs to, the quoted text, its speaker and its score.
 */
export class Passage {
    public constructor(
        public readonly provenance: PassageProvenance,
        public readonly patientId: string | null,
        public readonly text: string,
        public readonly speakerLabel: string,
        public readonly score: PassageScore,
    ) {}
}
