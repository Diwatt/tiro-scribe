/** A [startMs, endMs) span of an audio file. */
export class TimeRange {
    public constructor(
        public readonly startMs: number,
        public readonly endMs: number,
    ) {}

    public isValid(): boolean {
        return this.startMs >= 0 && this.endMs > this.startMs;
    }
}
