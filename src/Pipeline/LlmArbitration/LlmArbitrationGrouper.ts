import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import { LlmArbitrationCandidateIndex } from './Value/LlmArbitrationCandidateIndex';
import { LlmArbitrationGroup } from './Value/LlmArbitrationGroup';
import { LlmArbitrationSplit } from './Value/LlmArbitrationSplit';
import type { TurnTokenBudget } from './Value/TurnTokenBudget';

/**
 * LlmArbitrationGrouper - groups the uncertain turns for the LLM arbitration:
 * each group sits under the prompt's token budget, opens on a candidate and
 * carries up to CONTEXT_TURNS turns each side. A candidate too large for the
 * budget on its own is counted as excluded, never truncated.
 */
export class LlmArbitrationGrouper {
    public static readonly CONTEXT_TURNS = 2;
    public static readonly MAX_REQUEST_TOKENS = 1_200;

    public group(
        turns: readonly SpeechTurn[],
        candidates: readonly LlmArbitrationCandidateIndex[],
        tokenBudget: TurnTokenBudget,
    ): LlmArbitrationSplit {
        const eligible = this.getEligibleCandidatesOf(candidates, tokenBudget);

        return new LlmArbitrationSplit(
            this.getGroupsOf(turns, eligible, tokenBudget),
            candidates.length - eligible.length,
        );
    }

    private getEligibleCandidatesOf(
        candidates: readonly LlmArbitrationCandidateIndex[],
        tokenBudget: TurnTokenBudget,
    ): readonly LlmArbitrationCandidateIndex[] {
        return candidates.filter(
            (candidate) =>
                tokenBudget.getTokensOf(candidate.index, candidate.index) <= LlmArbitrationGrouper.MAX_REQUEST_TOKENS,
        );
    }

    /** The group opening on one candidate: two context turns each side, reduced
     * to the budget by dropping the farthest context first. */
    private getInitialGroupOf(
        turns: readonly SpeechTurn[],
        candidate: LlmArbitrationCandidateIndex,
        tokenBudget: TurnTokenBudget,
    ): LlmArbitrationGroup {
        let start = Math.max(0, candidate.index - LlmArbitrationGrouper.CONTEXT_TURNS);
        let end = Math.min(turns.length - 1, candidate.index + LlmArbitrationGrouper.CONTEXT_TURNS);
        while (start < end && tokenBudget.getTokensOf(start, end) > LlmArbitrationGrouper.MAX_REQUEST_TOKENS) {
            if (end > candidate.index) {
                end -= 1;
            } else if (start < candidate.index) {
                start += 1;
            } else {
                break;
            }
        }

        return new LlmArbitrationGroup([candidate.candidate], end, start);
    }

    private getGroupOf(
        turns: readonly SpeechTurn[],
        candidates: readonly LlmArbitrationCandidateIndex[],
        position: number,
        tokenBudget: TurnTokenBudget,
    ): LlmArbitrationGroup {
        let group = this.getInitialGroupOf(turns, candidates[position], tokenBudget);
        let nextPosition = position + 1;
        while (nextPosition < candidates.length) {
            const extended = this.getExtendedGroupOf(turns, candidates, nextPosition, group, tokenBudget);
            if (extended === null) {
                break;
            }
            group = extended;
            nextPosition += 1;
        }

        return group;
    }

    private getGroupsOf(
        turns: readonly SpeechTurn[],
        candidates: readonly LlmArbitrationCandidateIndex[],
        tokenBudget: TurnTokenBudget,
    ): readonly LlmArbitrationGroup[] {
        const groups: LlmArbitrationGroup[] = [];
        let position = 0;
        while (position < candidates.length) {
            const group = this.getGroupOf(turns, candidates, position, tokenBudget);
            groups.push(group);
            position += group.candidates.length;
        }

        return groups;
    }

    /** The group grown over the next candidate: null when it already sits far
     * enough to start another group, or when the budget refuses it. */
    private getExtendedGroupOf(
        turns: readonly SpeechTurn[],
        candidates: readonly LlmArbitrationCandidateIndex[],
        nextPosition: number,
        group: LlmArbitrationGroup,
        tokenBudget: TurnTokenBudget,
    ): LlmArbitrationGroup | null {
        const nextIndex = candidates[nextPosition].index;
        if (nextIndex <= group.endIndex) {
            return group.withCandidate(candidates[nextPosition].candidate, group.endIndex);
        }
        const maxIndex = group.endIndex + 1 + LlmArbitrationGrouper.CONTEXT_TURNS;
        if (nextIndex > maxIndex) {
            return null;
        }
        const targetIndex = Math.min(turns.length - 1, nextIndex + LlmArbitrationGrouper.CONTEXT_TURNS);
        if (tokenBudget.getTokensOf(group.startIndex, targetIndex) > LlmArbitrationGrouper.MAX_REQUEST_TOKENS) {
            return null;
        }

        return group.withCandidate(candidates[nextPosition].candidate, targetIndex);
    }
}

Container.register(LlmArbitrationGrouper, () => new LlmArbitrationGrouper());
