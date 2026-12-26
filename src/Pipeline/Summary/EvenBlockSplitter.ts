import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { SummaryBlockBudget } from './Value/SummaryBlockBudget';

/**
 * EvenBlockSplitter - splits a transcript into `nbBlocks` blocks of near-equal
 * cost: a dynamic programme over (block count, end turn) keeps every block
 * within the budget and places block costs as close as possible to the mean.
 */
export class EvenBlockSplitter {
    private readonly bestPenalty: number[][];
    private readonly cutStart: number[][];
    private readonly meanBlockCost: number;
    private readonly nbTurns: number;

    public constructor(
        private readonly turns: readonly SpeechTurn[],
        private readonly budget: SummaryBlockBudget,
        private readonly prefixCosts: readonly number[],
        private readonly nbBlocks: number,
    ) {
        this.nbTurns = turns.length;
        this.meanBlockCost = Math.ceil(prefixCosts[this.nbTurns] / nbBlocks);
        // bestPenalty[block][end]: smallest squared-gap sum for the first `end`
        // turns cut into `block` blocks; cutStart holds that last block's start.
        this.bestPenalty = Array.from({ length: nbBlocks + 1 }, () =>
            new Array<number>(this.nbTurns + 1).fill(Number.POSITIVE_INFINITY),
        );
        this.cutStart = Array.from({ length: nbBlocks + 1 }, () => new Array<number>(this.nbTurns + 1).fill(-1));
    }

    /** The `nbBlocks + 1` turn indices where the blocks start (first 0, last the
     * turn count), null when no split of that count fits the budget. */
    public getCutIndices(): number[] | null {
        this.bestPenalty[0][0] = 0;
        for (let block = 1; block <= this.nbBlocks; block += 1) {
            this.fillBlockRow(block);
        }
        if (!Number.isFinite(this.bestPenalty[this.nbBlocks][this.nbTurns])) {
            return null;
        }

        return this.readCutIndices();
    }

    /** Walks the block starts backwards: the range only grows, so the first
     * start out of budget ends the walk over this end turn. */
    private considerBlockEndingAt(block: number, end: number): void {
        for (let start = end - 1; start >= block - 1; start -= 1) {
            if (!this.budget.isRangeWithinLimits(this.turns, this.prefixCosts, start, end)) {
                break;
            }
            this.keepCandidateCut(block, end, start);
        }
    }

    private fillBlockRow(block: number): void {
        for (let end = block; end <= this.nbTurns; end += 1) {
            this.considerBlockEndingAt(block, end);
        }
    }

    private keepCandidateCut(block: number, end: number, start: number): void {
        const previousPenalty = this.bestPenalty[block - 1][start];
        if (!Number.isFinite(previousPenalty)) {
            return;
        }
        const gap = this.budget.getRangeCostOf(this.prefixCosts, start, end) - this.meanBlockCost;
        const penalty = previousPenalty + gap * gap;
        if (penalty < this.bestPenalty[block][end]) {
            this.bestPenalty[block][end] = penalty;
            this.cutStart[block][end] = start;
        }
    }

    private readCutIndices(): number[] {
        const cutIndices: number[] = [this.nbTurns];
        let end = this.nbTurns;
        for (let block = this.nbBlocks; block > 0; block -= 1) {
            end = this.cutStart[block][end];
            cutIndices.push(end);
        }

        return cutIndices.reverse();
    }
}
