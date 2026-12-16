/** One voiced run of the Silero 32 ms activity trace, in encounter milliseconds. */
export class VoicedInterval {
    public constructor(
        public readonly startMs: number,
        public readonly endMs: number,
    ) {}

    public getDurationMs(): number {
        return Math.max(0, this.endMs - this.startMs);
    }
}
