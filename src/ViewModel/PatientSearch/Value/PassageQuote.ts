import type { PassageSegment } from './PassageSegment';

/**
 * PassageQuote - what the card shows of one passage: the window cut around the
 * first matched word, and the whole passage once the reader asks for it, both
 * cut into plain and matched segments.
 */
export class PassageQuote {
    public constructor(
        public readonly collapsed: readonly PassageSegment[],
        public readonly full: readonly PassageSegment[],
        public readonly hasMore: boolean,
    ) {}

    /** The segments the card renders: the window, or the whole passage once opened. */
    public getSegments(isOpen: boolean): readonly PassageSegment[] {
        return isOpen ? this.full : this.collapsed;
    }
}
