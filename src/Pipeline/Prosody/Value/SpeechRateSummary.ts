/**
 * SpeechRateSummary - the articulation rate of one turn: its words over the
 * turn duration. A turn without words or without duration has no measurable
 * rate: 0 per minute, never a NaN.
 */
export class SpeechRateSummary {
    public static readonly MILLISECONDS_PER_MINUTE = 60_000;

    public constructor(
        public readonly nbWords: number,
        public readonly wordsPerMinute: number,
    ) {}

    public static of(nbWords: number, durationMs: number): SpeechRateSummary {
        if (nbWords <= 0 || durationMs <= 0) {
            return new SpeechRateSummary(nbWords, 0);
        }

        return new SpeechRateSummary(nbWords, (nbWords / durationMs) * SpeechRateSummary.MILLISECONDS_PER_MINUTE);
    }
}
