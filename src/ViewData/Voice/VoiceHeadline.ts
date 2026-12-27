/** The Voice tab's opening: the strongest change, the sentence naming two changes, or the stable wording. */
export class VoiceHeadline {
    public constructor(
        public readonly title: string,
        public readonly detail: string | null,
        public readonly isStable: boolean,
    ) {}
}
