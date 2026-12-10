import type { SpeechTurn } from './SpeechTurn';

/**
 * SpeechTurnSplit - the two halves one turn was cut into: the first keeps the
 * parent's opening bound, the second its closing bound, and their texts
 * concatenate back to the parent's exact text.
 */
export class SpeechTurnSplit {
    public constructor(
        public readonly first: SpeechTurn,
        public readonly second: SpeechTurn,
    ) {}
}
