import type { SummaryBlockBudget } from './Value/SummaryBlockBudget';
import type { SpeakerTurnLine } from './Value/SpeakerTurnLine';

/**
 * EvenBlockSplitter - splits a transcript into `nbBlocks` blocks of near-equal
 * cost: a dynamic programme over (block count, end line) keeps every block
 * within the budget and places block costs as close as possible to the mean.
 */
export class EvenBlockSplitter {
    private readonly bestPenalty: number[][];
    private readonly cutStart: number[][];
    private readonly meanBlockCost: number;
    private readonly nbLines: number;

    public constructor(
        private readonly lines: readonly SpeakerTurnLine[],
        private readonly budget: SummaryBlockBudget,
        private readonly prefixCosts: readonly number[],
        private readonly nbBlocks: number,
    ) {
        this.nbLines = lines.length;
        this.meanBlockCost = Math.ceil(prefixCosts[this.nbLines] / nbBlocks);
        // bestPenalty[block][end]: smallest squared-gap sum for the first `end`
        // lines cut into `block` blocks; cutStart holds that last block's start.
        this.bestPenalty = Array.from({ length: nbBlocks + 1 }, () =>
            new Array<number>(this.nbLines + 1).fill(Number.POSITIVE_INFINITY),
        );
        this.cutStart = Array.from({ length: nbBlocks + 1 }, () => new Array<number>(this.nbLines + 1).fill(-1));
    }

    /** The `nbBlocks + 1` line indices where the blocks start (first 0, last the
     * line count), null when no split of that count fits the budget. */
    public getCutIndices(): number[] | null {
        this.bestPenalty[0][0] = 0;
        for (let block = 1; block <= this.nbBlocks; block += 1) {
            this.fillBlockRow(block);
        }
        if (!Number.isFinite(this.bestPenalty[this.nbBlocks][this.nbLines])) {
            return null;
        }

        return this.readCutIndices();
    }

    /** Walks the block starts backwards: the range only grows, so the first
     * start out of budget ends the walk over this end line. */
    private considerBlockEndingAt(block: number, end: number): void {
        for (let start = end - 1; start >= block - 1; start -= 1) {
            if (!this.budget.isRangeWithinLimits(this.lines, this.prefixCosts, start, end)) {
                break;
            }
            this.keepCandidateCut(block, end, start);
        }
    }

    private fillBlockRow(block: number): void {
        for (let end = block; end <= this.nbLines; end += 1) {
            this.considerBlockEndingAt(block, end);
        }
    }

    private keepCandidateCut(block: number, end: number, start: number): void {
        const previousPenalty = this.bestPenalty[block - 1][start];
        if (!Number.isFinite(previousPenalty)) {
            return;
        }
        const gap = this.budget.getRangeCost(this.prefixCosts, start, end) - this.meanBlockCost;
        const penalty = previousPenalty + gap * gap;
        if (penalty < this.bestPenalty[block][end]) {
            this.bestPenalty[block][end] = penalty;
            this.cutStart[block][end] = start;
        }
    }

    private readCutIndices(): number[] {
        const cutIndices: number[] = [this.nbLines];
        let end = this.nbLines;
        for (let block = this.nbBlocks; block > 0; block -= 1) {
            end = this.cutStart[block][end];
            cutIndices.push(end);
        }

        return cutIndices.reverse();
    }
}
