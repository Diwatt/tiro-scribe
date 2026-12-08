import type { SpeechWord } from 'on-device-speech';
import type { TrackWordInsertion } from './TrackWordInsertion';

/**
 * WordAlignment - the outcome of one track aligned against one reference turn:
 * the track word each reference word matched (null when none), the track words
 * left without a counterpart, and how many reference words found one.
 */
export class WordAlignment {
    public constructor(
        public readonly matches: readonly (SpeechWord | null)[],
        public readonly insertions: readonly TrackWordInsertion[],
        public readonly nbMatched: number,
    ) {}

    public getMatchedWords(): SpeechWord[] {
        return this.matches.filter((word): word is SpeechWord => word !== null);
    }

    /** Whether the track brought any word over this turn: matched against the
     * reference, or in excess. A track that said nothing has neither. */
    public hasTrackWords(): boolean {
        return this.nbMatched > 0 || this.insertions.length > 0;
    }
}
