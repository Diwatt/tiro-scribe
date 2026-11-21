/** The [startMs, endMs) bounds the golden run recorded for one ASR window (1-based window number). */
export class ExpectedWindowBounds {
    public constructor(
        public readonly windowNumber: number,
        public readonly startMs: number,
        public readonly endMs: number,
    ) {}
}
