/** A piece of a speech turn: spoken words or a silence inside the turn. */
export enum TranscriptSegmentKind {
    Pause = 'pause',
    Speech = 'speech',
}

/** Spoken text or in-turn pause, in reading order. */
export class TranscriptSegment {
    private constructor(
        public readonly kind: TranscriptSegmentKind,
        public readonly text: string,
        public readonly durationMs: number,
    ) {}

    public static pause(durationMs: number): TranscriptSegment {
        return new TranscriptSegment(TranscriptSegmentKind.Pause, '', durationMs);
    }

    public static speech(text: string): TranscriptSegment {
        return new TranscriptSegment(TranscriptSegmentKind.Speech, text, 0);
    }

    public isPause(): boolean {
        return this.kind === TranscriptSegmentKind.Pause;
    }
}
