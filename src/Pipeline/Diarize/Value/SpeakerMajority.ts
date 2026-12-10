/**
 * SpeakerMajority - the voice that won one job's vote, with the components of
 * its confidence: the purity of the majority over the phrases' covered span,
 * the reliability of the confidence they carry and their weighted Ward margin.
 */
export class SpeakerMajority {
    public constructor(
        public readonly speakerLabel: string,
        public readonly purity: number,
        public readonly reliability: number,
        public readonly wardMargin: number,
    ) {}

    /** A job straddling two voices is diluted twice: once by the loss of
     * majority, once by the phrase speakers' own doubt. */
    public getConfidence(): number {
        return Math.min(1, this.purity * this.reliability);
    }
}
