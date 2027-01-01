/** The bounds of one word the query matched, and the part of them a window keeps. */
export class MatchedRange {
    public constructor(
        public readonly start: number,
        public readonly end: number,
    ) {}

    /** The bounds inside the window, or null when the window does not touch the word. */
    public getClipped(windowStart: number, windowEnd: number): MatchedRange | null {
        const start = Math.max(this.start, windowStart);
        const end = Math.min(this.end, windowEnd);

        return end > start ? new MatchedRange(start, end) : null;
    }
}
