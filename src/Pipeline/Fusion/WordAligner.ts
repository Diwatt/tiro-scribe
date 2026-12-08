import type { SpeechWord } from 'on-device-speech';
import { Container } from '@/Core/Container';
import type { ComparedWord } from './Value/ComparedWord';
import { TrackWordInsertion } from './Value/TrackWordInsertion';
import { WordAlignment } from './Value/WordAlignment';

/**
 * WordAligner - the word alignment of one track against one reference turn
 * (Needleman-Wunsch over gaps). A gap is a word skipped on one side and costs
 * one; a matching pair costs nothing; two different words may never pair, which
 * is why replacing a word always reads as one gap on each side. On equal cost a
 * reference gap is taken before a track gap, so the word of a substitution lands
 * on the reference position it replaces instead of trailing the turn.
 */
export class WordAligner {
    private static readonly GAP_COST = 1;

    private static readonly MATCH_COST = 0;

    public align(referenceWords: readonly ComparedWord[], trackWords: readonly ComparedWord[]): WordAlignment {
        const costs = WordAligner.getCostsOf(referenceWords, trackWords);

        return WordAligner.getAlignmentOfCosts(referenceWords, trackWords, costs);
    }

    private static getAlignmentOfCosts(
        referenceWords: readonly ComparedWord[],
        trackWords: readonly ComparedWord[],
        costs: readonly (readonly number[])[],
    ): WordAlignment {
        const matches: (SpeechWord | null)[] = referenceWords.map(() => null);
        const insertions: TrackWordInsertion[] = [];
        let nbMatched = 0;
        let referenceIndex = referenceWords.length;
        let trackIndex = trackWords.length;
        while (referenceIndex > 0 || trackIndex > 0) {
            if (referenceIndex > 0 && trackIndex > 0) {
                const referenceWord = referenceWords[referenceIndex - 1];
                const trackWord = trackWords[trackIndex - 1];
                if (
                    referenceWord.normalized === trackWord.normalized &&
                    costs[referenceIndex][trackIndex] === costs[referenceIndex - 1][trackIndex - 1]
                ) {
                    matches[referenceIndex - 1] = trackWord.sourceWord;
                    nbMatched += 1;
                    referenceIndex -= 1;
                    trackIndex -= 1;
                    continue;
                }
            }
            if (
                referenceIndex > 0 &&
                costs[referenceIndex][trackIndex] === costs[referenceIndex - 1][trackIndex] + WordAligner.GAP_COST
            ) {
                referenceIndex -= 1;
                continue;
            }
            insertions.unshift(new TrackWordInsertion(referenceIndex, trackWords[trackIndex - 1]));
            trackIndex -= 1;
        }

        return new WordAlignment(matches, insertions, nbMatched);
    }

    private static getCostsOf(referenceWords: readonly ComparedWord[], trackWords: readonly ComparedWord[]): number[][] {
        /** costs[i][j] = how many gaps it takes to align the first i reference
         * words with the first j track words. */
        const costs: number[][] = [];
        for (let referenceIndex = 0; referenceIndex <= referenceWords.length; referenceIndex += 1) {
            const row = new Array<number>(trackWords.length + 1).fill(0);
            row[0] = referenceIndex * WordAligner.GAP_COST;
            costs.push(row);
        }
        const firstRow = costs[0];
        for (let trackIndex = 0; trackIndex <= trackWords.length; trackIndex += 1) {
            firstRow[trackIndex] = trackIndex * WordAligner.GAP_COST;
        }
        for (let referenceIndex = 1; referenceIndex <= referenceWords.length; referenceIndex += 1) {
            for (let trackIndex = 1; trackIndex <= trackWords.length; trackIndex += 1) {
                const nextRow = costs[referenceIndex];
                const previousRow = costs[referenceIndex - 1];
                const pairCost = WordAligner.getPairCostOf(
                    referenceWords[referenceIndex - 1],
                    trackWords[trackIndex - 1],
                );
                nextRow[trackIndex] = Math.min(
                    previousRow[trackIndex - 1] + pairCost,
                    previousRow[trackIndex] + WordAligner.GAP_COST,
                    nextRow[trackIndex - 1] + WordAligner.GAP_COST,
                );
            }
        }

        return costs;
    }

    private static getPairCostOf(referenceWord: ComparedWord, trackWord: ComparedWord): number {
        if (referenceWord.normalized === trackWord.normalized) {
            return WordAligner.MATCH_COST;
        }

        return Number.POSITIVE_INFINITY;
    }
}

Container.register(WordAligner, () => new WordAligner());
