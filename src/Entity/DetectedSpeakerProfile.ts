/** Speaker profile detected during the encounter. */
export class DetectedSpeakerProfile {
    public constructor(
        public label: string,
        public embedding: number[],
        public identifiedParticipantUuid: string | null,
        public displayName: string | null,
    ) {}
}
