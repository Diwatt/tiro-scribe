/** The words of one voice inside a passage. */
export class PassageVoice {
    public constructor(
        public readonly speakerLabel: string,
        public readonly text: string,
    ) {}
}
