import type { SpeakerTurnLine } from './SpeakerTurnLine';

/**
 * SummaryBlockPlan - one block of an encounter, as the summary step plans it:
 * the prompt lines it covers, in reading order, and the bounds it spans.
 */
export class SummaryBlockPlan {
    public constructor(
        public readonly index: number,
        public readonly lines: readonly SpeakerTurnLine[],
    ) {}

    public getEndTime(): number {
        return this.lines[this.lines.length - 1]?.getEndTime() ?? 0;
    }

    public getStartTime(): number {
        return this.lines[0]?.getStartTime() ?? 0;
    }
}
