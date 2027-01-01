/**
 * TimedText - the generic transcriber unit the speaker re-stitching works on:
 * one timed piece of transcript text ({ startMs, endMs, text }). Each unit is
 * attributed to the majority speaker over its interval; a unit straddling two
 * speakers keeps its bounds and receives a diluted speaker confidence.
 */
export class TimedText {
    public constructor(
        public readonly startMs: number,
        public readonly endMs: number,
        public readonly text: string,
    ) {}
}
