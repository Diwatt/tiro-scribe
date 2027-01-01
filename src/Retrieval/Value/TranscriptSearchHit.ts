import type { ChunkProvenance } from './ChunkProvenance';
import type { PassageScore } from './PassageScore';

/**
 * TranscriptSearchHit - one ranked passage with the provenance of its chunk,
 * the patient it belongs to, the quoted text, its speaker and its score.
 */
export class TranscriptSearchHit {
    public constructor(
        public readonly provenance: ChunkProvenance,
        public readonly patientId: string | null,
        public readonly text: string,
        public readonly speakerLabel: string,
        public readonly score: PassageScore,
    ) {}
}
