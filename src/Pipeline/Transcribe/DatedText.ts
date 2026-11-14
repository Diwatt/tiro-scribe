/**
 * DatedText - the generic transcriber unit the speaker re-stitching works on:
 * one dated piece of transcript text ({ startMs, endMs, text }), matching the
 * segments Whisper emits in timestamps mode. The temporary Parakeet adapter
 * groups its tokens into one DatedText per AsrRunInput (the VAD phrase
 * bounds, not model token times). Each unit is attributed to the majority
 * speaker over its interval; a unit straddling two speakers is never cut —
 * it keeps its bounds and receives a diluted speaker confidence.
 */
export class DatedText {
    private constructor(
        public readonly startMs: number,
        public readonly endMs: number,
        public readonly text: string,
    ) {}

    public static create(startMs: number, endMs: number, text: string): DatedText {
        return new DatedText(startMs, endMs, text);
    }
}
