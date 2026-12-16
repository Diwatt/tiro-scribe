/** One retained patient merged turn's articulation sample: syllables over its voice activity phonation. */
export class ArticulationSample {
    public constructor(
        public readonly startTime: number,
        public readonly nbSyllables: number,
        public readonly phonationMs: number,
    ) {}

    public getSyllablesPerSecond(): number {
        if (this.phonationMs <= 0) {
            return 0;
        }

        return this.nbSyllables / (this.phonationMs / 1000);
    }
}
