import { LexicalChunkScorer } from './LexicalChunkScorer';
import { LexicalChunkHit } from './Value/LexicalChunkHit';
import type { LexicalChunkScore } from './Value/LexicalChunkScore';
import type { LexicalQuery } from './Value/LexicalQuery';
import type { LexicalTermOccurrence } from './Value/LexicalTermOccurrence';

/**
 * LexicalMatchRanker - orders the scored chunks of a lexical search: score
 * descending, chunk id ascending, capped to the limit and mapped to hits.
 */
export class LexicalMatchRanker {
    public static rank(
        query: LexicalQuery,
        occurrences: readonly LexicalTermOccurrence[],
        limit: number,
    ): LexicalChunkHit[] {
        const scores = LexicalChunkScorer.score(query, occurrences);
        const rankedScores = LexicalMatchRanker.getRankedScoresOf(scores);

        return rankedScores.slice(0, limit).map((score) => new LexicalChunkHit(score.chunkId, score.hasExactMatch));
    }

    private static getRankedScoresOf(scores: readonly LexicalChunkScore[]): LexicalChunkScore[] {
        return [...scores].sort((first, second) => {
            const scoreDelta = second.score - first.score;

            return scoreDelta !== 0 ? scoreDelta : first.chunkId.localeCompare(second.chunkId);
        });
    }
}
