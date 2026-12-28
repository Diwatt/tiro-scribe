import type { LexicalTermOccurrence } from './Value/LexicalTermOccurrence';

/**
 * LexicalDocumentFrequency - the light corpus statistics of one lexical search
 * pass: the distinct chunk count and how many chunks carry each token, turned
 * into a smooth inverse document frequency without a stop-word list.
 */
export class LexicalDocumentFrequency {
    private readonly documentFrequencyByToken: Map<string, number>;
    private readonly nbChunks: number;

    public constructor(occurrences: readonly LexicalTermOccurrence[]) {
        const chunkIdsByToken = LexicalDocumentFrequency.getChunkIdsByTokenOf(occurrences);
        this.nbChunks = new Set(occurrences.map((occurrence) => occurrence.chunkId)).size;
        this.documentFrequencyByToken = new Map<string, number>();
        for (const [token, chunkIds] of chunkIdsByToken) {
            this.documentFrequencyByToken.set(token, chunkIds.size);
        }
    }

    public getInverseDocumentFrequencyOf(token: string): number {
        const documentFrequency = this.documentFrequencyByToken.get(token) ?? 0;

        return Math.log(1 + (this.nbChunks - documentFrequency + 0.5) / (documentFrequency + 0.5));
    }

    private static getChunkIdsByTokenOf(
        occurrences: readonly LexicalTermOccurrence[],
    ): Map<string, Set<string>> {
        const chunkIdsByToken = new Map<string, Set<string>>();
        for (const occurrence of occurrences) {
            const chunkIds = chunkIdsByToken.get(occurrence.token) ?? new Set<string>();
            chunkIds.add(occurrence.chunkId);
            chunkIdsByToken.set(occurrence.token, chunkIds);
        }

        return chunkIdsByToken;
    }
}
