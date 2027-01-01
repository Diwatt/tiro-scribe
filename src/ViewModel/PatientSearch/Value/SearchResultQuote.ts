import type { SearchResultSegment } from './SearchResultSegment';

/**
 * SearchResultQuote - what the card shows of one passage: the window cut around the
 * first matched word, and the whole passage once the reader asks for it, both
 * cut into plain and matched segments.
 */
export class SearchResultQuote {
    public constructor(
        public readonly collapsed: readonly SearchResultSegment[],
        public readonly full: readonly SearchResultSegment[],
        public readonly hasMore: boolean,
    ) {}

    /** The segments the card renders: the window, or the whole passage once opened. */
    public getSegments(isOpen: boolean): readonly SearchResultSegment[] {
        return isOpen ? this.full : this.collapsed;
    }
}
