import type { ComparedWord } from './ComparedWord';

/**
 * TrackWordInsertion - one track word with no reference counterpart, and where it
 * falls: referenceIndex is the reference word it precedes, the reference word
 * count when it trails the turn.
 */
export class TrackWordInsertion {
    public constructor(
        public readonly referenceIndex: number,
        public readonly word: ComparedWord,
    ) {}
}
