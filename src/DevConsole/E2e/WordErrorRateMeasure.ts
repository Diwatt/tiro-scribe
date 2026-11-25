/** Errors of one transcript against its reference: the edit distance over
 * normalized words, the reference size and the resulting percentage. */
export class WordErrorRateMeasure {
    public constructor(
        public readonly nbErrors: number,
        public readonly nbReferenceWords: number,
    ) {}

    public getPercent(): number {
        return (100 * this.nbErrors) / this.nbReferenceWords;
    }
}
