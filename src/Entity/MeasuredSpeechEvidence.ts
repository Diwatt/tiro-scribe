/**
 * MeasuredSpeechEvidence - the voice vote behind one turn: the purity of the
 * majority speaker over the turn, the reliability of the phrases it overlaps
 * and the raw Ward margin of the split (0 when the split had no contest).
 */
export class MeasuredSpeechEvidence {
    public constructor(
        public readonly speakerPurity: number,
        public readonly speakerReliability: number,
        public readonly wardMargin: number,
    ) {}
}
