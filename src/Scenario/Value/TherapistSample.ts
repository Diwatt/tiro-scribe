/** The optional short therapist recording used to enroll the therapist voice reference. */
export class TherapistSample {
    public constructor(
        public readonly file: string,
        public readonly durationSec: number,
    ) {}
}
