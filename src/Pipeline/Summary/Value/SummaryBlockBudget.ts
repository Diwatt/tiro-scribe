import type { SpeechTurn } from '@/Entity/SpeechTurn';

/**
 * SummaryBlockBudget - what one summary block may carry: a character budget
 * and a duration cap on the transcript lines the prompt holds. The line cost
 * approximates the `T: ` prefix and the newline, so only the ratio matters.
 */
export class SummaryBlockBudget {
    public constructor(
        public readonly maxChars: number,
        public readonly maxDurationMs: number,
        public readonly lineOverheadChars: number,
    ) {}

    /** The line cost of one turn: its text plus the speaker prefix and newline. */
    public getLineCostOf(turn: SpeechTurn): number {
        return turn.text.length + this.lineOverheadChars;
    }

    /** Prefix sums of the line costs: the range [from, to) costs prefixCosts[to] - prefixCosts[from]. */
    public getPrefixCostsOf(turns: readonly SpeechTurn[]): number[] {
        const prefixCosts: number[] = [0];
        for (const turn of turns) {
            prefixCosts.push(prefixCosts[prefixCosts.length - 1] + this.getLineCostOf(turn));
        }

        return prefixCosts;
    }

    /** The line cost of the turns [from, to). */
    public getRangeCostOf(prefixCosts: readonly number[], from: number, to: number): number {
        return prefixCosts[to] - prefixCosts[from];
    }

    /** Whether the turns [from, to) fit one block: character budget and duration cap. */
    public isRangeWithinLimits(
        turns: readonly SpeechTurn[],
        prefixCosts: readonly number[],
        from: number,
        to: number,
    ): boolean {
        const durationMs = turns[to - 1].endTime - turns[from].startTime;

        return this.getRangeCostOf(prefixCosts, from, to) <= this.maxChars && durationMs <= this.maxDurationMs;
    }
}
