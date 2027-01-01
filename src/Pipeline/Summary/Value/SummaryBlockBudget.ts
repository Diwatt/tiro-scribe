import type { SpeakerTurnLine } from './SpeakerTurnLine';

/**
 * SummaryBlockBudget - what one summary block may carry: a character budget
 * and a duration cap on the transcript lines the prompt holds. The line cost
 * approximates the `T: ` prefix and the newline, counted once per merged line,
 * so only the ratio matters.
 */
export class SummaryBlockBudget {
    public constructor(
        public readonly maxChars: number,
        public readonly maxDurationMs: number,
        public readonly lineOverheadChars: number,
    ) {}

    /** The line cost of one prompt line: its merged text plus the speaker prefix and newline. */
    public getLineCost(line: SpeakerTurnLine): number {
        return line.getText().length + this.lineOverheadChars;
    }

    /** Prefix sums of the line costs: the range [from, to) costs prefixCosts[to] - prefixCosts[from]. */
    public getPrefixCosts(lines: readonly SpeakerTurnLine[]): number[] {
        const prefixCosts: number[] = [0];
        for (const line of lines) {
            prefixCosts.push(prefixCosts[prefixCosts.length - 1] + this.getLineCost(line));
        }

        return prefixCosts;
    }

    /** The line cost of the lines [from, to). */
    public getRangeCost(prefixCosts: readonly number[], from: number, to: number): number {
        return prefixCosts[to] - prefixCosts[from];
    }

    /** Whether the lines [from, to) fit one block: character budget and duration cap. */
    public isRangeWithinLimits(
        lines: readonly SpeakerTurnLine[],
        prefixCosts: readonly number[],
        from: number,
        to: number,
    ): boolean {
        const durationMs = lines[to - 1].getEndTime() - lines[from].getStartTime();

        return this.getRangeCost(prefixCosts, from, to) <= this.maxChars && durationMs <= this.maxDurationMs;
    }
}
