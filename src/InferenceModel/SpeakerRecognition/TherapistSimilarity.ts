import type { ReferenceDistance } from './ReferenceDistance';

/** The raw-space cosine of one vector against the therapist references, with
 * the reference that won it. */
export class TherapistSimilarity {
    public constructor(
        public readonly similarity: number,
        public readonly distance: ReferenceDistance,
    ) {}
}
