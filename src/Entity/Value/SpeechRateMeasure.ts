/** SpeechRateMeasure - how fast a turn is spoken: its words per minute and its acoustic syllable count. */
export class SpeechRateMeasure {
    public constructor(
        public readonly wordsPerMinute: number,
        public readonly nbSyllables: number,
    ) {}
}
