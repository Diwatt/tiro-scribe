import type { SyllableFrameSequence } from './SyllableFrameSequence';

/** Acoustic syllable stage of one turn: the fine 25 ms / 10 ms frame sequence and its syllable count. */
export class SpeechTurnSyllables {
    public constructor(
        public readonly frames: SyllableFrameSequence,
        public readonly nbSyllables: number,
    ) {}
}
