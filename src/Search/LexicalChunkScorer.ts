import { LexicalDocumentFrequency } from './LexicalDocumentFrequency';
import { LexicalChunkScore } from './Value/LexicalChunkScore';
import type { LexicalQuery } from './Value/LexicalQuery';
import type { LexicalTermOccurrence } from './Value/LexicalTermOccurrence';

/**
 * LexicalChunkScorer - scores the chunks of one lexical search pass from the
 * matched token occurrences: exact tokens weigh full, phonetic-only tokens
 * half, each multiplied by the token inverse document frequency and the token
 * count in the chunk.
 */
export class LexicalChunkScorer {
    public static readonly PHONETIC_MATCH_WEIGHT = 0.5;

    public static score(query: LexicalQuery, occurrences: readonly LexicalTermOccurrence[]): LexicalChunkScore[] {
        const documentFrequency = new LexicalDocumentFrequency(occurrences);
        const scoresByChunkId = new Map<string, number>();
        const exactChunkIds = new Set<string>();
        for (const occurrence of occurrences) {
            const isExact = query.containsToken(occurrence.token);
            if (isExact) {
                exactChunkIds.add(occurrence.chunkId);
            }
            const weight = LexicalChunkScorer.getMatchWeightOf(occurrence, isExact, documentFrequency);
            const previousScore = scoresByChunkId.get(occurrence.chunkId) ?? 0;
            scoresByChunkId.set(occurrence.chunkId, previousScore + occurrence.termCount * weight);
        }
        const scores: LexicalChunkScore[] = [];
        for (const [chunkId, score] of scoresByChunkId) {
            scores.push(new LexicalChunkScore(chunkId, score, exactChunkIds.has(chunkId)));
        }

        return scores;
    }

    private static getMatchWeightOf(
        occurrence: LexicalTermOccurrence,
        isExact: boolean,
        documentFrequency: LexicalDocumentFrequency,
    ): number {
        const inverseDocumentFrequency = documentFrequency.getInverseDocumentFrequencyOf(occurrence.token);
        const matchFactor = isExact ? 1 : LexicalChunkScorer.PHONETIC_MATCH_WEIGHT;

        return inverseDocumentFrequency * matchFactor;
    }
}
