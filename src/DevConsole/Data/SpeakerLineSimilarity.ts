/** One chunk's similarity toward one enrolled profile. */
export class SpeakerLineSimilarity {
    public constructor(
        public readonly actualVoice: string,
        public readonly profile: string,
        public readonly similarity: number,
    ) {}
}
