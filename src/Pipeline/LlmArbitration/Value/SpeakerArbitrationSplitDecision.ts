/** One split proposed by the LLM: the turn, the word the second half starts at
 * (0-based, strictly inside the turn) and the two speakers. No text, no time. */
export class SpeakerArbitrationSplitDecision {
    public constructor(
        public readonly turnId: string,
        public readonly splitBeforeWord: number,
        public readonly firstSpeaker: string,
        public readonly secondSpeaker: string,
    ) {}
}
