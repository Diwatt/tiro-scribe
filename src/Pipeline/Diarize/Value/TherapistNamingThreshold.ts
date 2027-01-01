/**
 * TherapistNamingThreshold - the two bounds a session's voice must clear to be
 * named therapist: the gross similarity floor against the references, and the
 * least margin over the runner-up voice that keeps the naming out of doubt.
 */
export class TherapistNamingThreshold {
    public constructor(
        public readonly floor: number,
        public readonly minMargin: number,
    ) {}
}
