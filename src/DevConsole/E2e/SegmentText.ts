/** The transcript text of one ASR segment (1-based segment number). */
export class SegmentText {
    public constructor(
        public readonly segmentNumber: number,
        public readonly text: string,
    ) {}

    /** The complete transcript, one labeled line per segment, for the run verdict. */
    public static getFullTranscriptOf(segments: readonly SegmentText[]): string {
        return segments.map((segment) => `s${segment.segmentNumber}: ${segment.text}`).join('\n');
    }
}
