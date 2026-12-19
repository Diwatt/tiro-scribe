/**
 * SpeechTurnProsodyTiming - wall-clock cost of one turn analysis in integer
 * milliseconds; the substages always sum to elapsedMs.
 */
export class SpeechTurnProsodyTiming {
    public readonly elapsedMs: number;

    public constructor(
        public readonly crepeMs: number,
        public readonly periodicityMs: number,
        public readonly highFrequencyMs: number,
        public readonly syllablesMs: number,
        public readonly otherMs: number,
    ) {
        this.elapsedMs = crepeMs + periodicityMs + highFrequencyMs + syllablesMs + otherMs;
    }
}
