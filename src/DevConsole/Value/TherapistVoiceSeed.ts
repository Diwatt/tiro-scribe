/** The dev therapist one diarization bench run seeded, with the capture it read and its measured voice range. */
export class TherapistVoiceSeed {
    public constructor(
        public readonly therapistUuid: string,
        public readonly closeWavPath: string,
        public readonly closeDurationMs: number,
        public readonly farWavPath: string | null,
    ) {}
}
