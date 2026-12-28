import { MergedRank } from './Value/MergedRank';

/**
 * ReciprocalRankMerger - merges ranked id lists into one score per item:
 * score = sum over lists of 1 / (k + rank), rank starting at 1. An item
 * repeated in one list counts once, and ties break on the item id so the
 * merge stays deterministic.
 */
export class ReciprocalRankMerger {
    public static readonly DEFAULT_K = 60;

    public static merge(
        rankings: readonly (readonly string[])[],
        k: number = ReciprocalRankMerger.DEFAULT_K,
    ): MergedRank[] {
        const scoresByItemId = ReciprocalRankMerger.getScoresOf(rankings, k);

        return ReciprocalRankMerger.getMergedRanksOf(scoresByItemId);
    }

    private static addRankingScores(
        ranking: readonly string[],
        k: number,
        scoresByItemId: Map<string, number>,
    ): void {
        let rank = 0;
        const seenItemIds = new Set<string>();
        for (const itemId of ranking) {
            if (seenItemIds.has(itemId)) {
                continue;
            }
            seenItemIds.add(itemId);
            rank += 1;
            const score = 1 / (k + rank);
            scoresByItemId.set(itemId, (scoresByItemId.get(itemId) ?? 0) + score);
        }
    }

    private static getMergedRanksOf(scoresByItemId: ReadonlyMap<string, number>): MergedRank[] {
        const mergedRanks: MergedRank[] = [];
        for (const [itemId, score] of scoresByItemId) {
            mergedRanks.push(new MergedRank(itemId, score));
        }
        mergedRanks.sort((first, second) => {
            if (second.score !== first.score) {
                return second.score - first.score;
            }

            return first.itemId.localeCompare(second.itemId);
        });

        return mergedRanks;
    }

    private static getScoresOf(rankings: readonly (readonly string[])[], k: number): Map<string, number> {
        const scoresByItemId = new Map<string, number>();
        for (const ranking of rankings) {
            ReciprocalRankMerger.addRankingScores(ranking, k, scoresByItemId);
        }

        return scoresByItemId;
    }
}
