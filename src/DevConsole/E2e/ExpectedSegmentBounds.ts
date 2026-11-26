/** The [startMs, endMs) bounds the golden run recorded for one ASR segment (1-based segment number). */
export class ExpectedSegmentBounds {
    public constructor(
        public readonly segmentNumber: number,
        public readonly startMs: number,
        public readonly endMs: number,
    ) {}
}
