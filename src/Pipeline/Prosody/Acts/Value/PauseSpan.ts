/** One silence inside a speech turn: the gap between two spoken runs, in ms of the session clock. */
export class PauseSpan {
    public constructor(
        public readonly startMs: number,
        public readonly endMs: number,
    ) {}

    public getDurationMs(): number {
        return this.endMs - this.startMs;
    }
}
