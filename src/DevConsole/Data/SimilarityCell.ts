/** One (actual voice, enrolled profile) cell of the similarity matrix. */
export class SimilarityCell {
    public constructor(
        public readonly actualVoice: string,
        public readonly profile: string,
        public readonly minSimilarity: number,
        public readonly maxSimilarity: number,
        public readonly nbChunks: number,
        private readonly meanSimilarity: number,
    ) {}

    public static getMean(values: readonly number[]): number {
        return values.reduce((total, value) => total + value, 0) / values.length;
    }

    public getMeanSimilarity(): number {
        return this.meanSimilarity;
    }
}
