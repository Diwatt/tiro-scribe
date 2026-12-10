import { Container } from '@/Core/Container';
import { LlmArbitrationGroup } from './Value/LlmArbitrationGroup';
import { LlmArbitrationSplit } from './Value/LlmArbitrationSplit';
import type { LlmArbitrationTurn } from './Value/LlmArbitrationTurn';
import type { TurnTokenBudget } from './Value/TurnTokenBudget';

/**
 * LlmArbitrationGrouper - cuts the whole transcript into chronological groups
 * under the prompt's token budget, always on whole turns: the LLM sees every
 * turn, so a purely semantic inconsistency is never left out. Two consecutive
 * groups share their last OVERLAP_TURNS turns, so no short exchange is cut on a
 * boundary. A turn too large for the budget on its own is counted as excluded,
 * never truncated.
 */
export class LlmArbitrationGrouper {
    public static readonly MAX_REQUEST_TOKENS = 1_200;
    /** A short model loses track of long turn lists: twenty numbered turns keep
     * every line in its attention. */
    public static readonly MAX_REQUEST_TURNS = 20;
    /** The turns two consecutive groups share: a two-to-four line exchange is
     * never split across a boundary. */
    public static readonly OVERLAP_TURNS = 3;

    public group(turns: readonly LlmArbitrationTurn[], tokenBudget: TurnTokenBudget): LlmArbitrationSplit {
        const groups: LlmArbitrationGroup[] = [];
        let excludedTurns = 0;
        let startIndex = 0;
        while (startIndex < turns.length) {
            if (tokenBudget.getTokensOf(startIndex, startIndex) > LlmArbitrationGrouper.MAX_REQUEST_TOKENS) {
                excludedTurns += 1;
                startIndex += 1;
                continue;
            }
            const endIndex = LlmArbitrationGrouper.getEndIndexOf(turns, startIndex, tokenBudget);
            groups.push(new LlmArbitrationGroup(turns.slice(startIndex, endIndex + 1), endIndex, startIndex));
            if (endIndex >= turns.length - 1) {
                break;
            }
            startIndex = Math.max(startIndex + 1, endIndex - (LlmArbitrationGrouper.OVERLAP_TURNS - 1));
        }

        return new LlmArbitrationSplit(groups, excludedTurns);
    }

    /** The last turn the budget can still add: whole turns only, never a cut,
     * and never more than MAX_REQUEST_TURNS lines. */
    private static getEndIndexOf(
        turns: readonly LlmArbitrationTurn[],
        startIndex: number,
        tokenBudget: TurnTokenBudget,
    ): number {
        let endIndex = startIndex;
        while (
            endIndex + 1 < turns.length &&
            endIndex - startIndex + 2 <= LlmArbitrationGrouper.MAX_REQUEST_TURNS &&
            tokenBudget.getTokensOf(startIndex, endIndex + 1) <= LlmArbitrationGrouper.MAX_REQUEST_TOKENS
        ) {
            endIndex += 1;
        }

        return endIndex;
    }
}

Container.register(LlmArbitrationGrouper, () => new LlmArbitrationGrouper());
