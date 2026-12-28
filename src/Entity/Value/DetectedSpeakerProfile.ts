/** Speaker profile detected during the encounter. */
export class DetectedSpeakerProfile {
    public constructor(
        public readonly label: string,
        public readonly embedding: number[],
        public readonly identifiedParticipantUuid: string | null,
        public readonly displayName: string | null,
    ) {}
}
