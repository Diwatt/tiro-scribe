/** The voice identification screen's view: the session recap, the optional
 * closest subject and the naming context. */
export class VoiceIdentificationView {
    public constructor(
        public readonly encounterTitle: string,
        public readonly durationLabel: string,
        public readonly summaryParagraphs: readonly string[],
        public readonly closestPatientName: string | null,
        public readonly pseudonym: string,
        public readonly isProvisional: boolean,
    ) {}
}
