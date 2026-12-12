import type { SpeechTurn } from '@/Entity/SpeechTurn';

/**
 * SummaryBlockPlan - one block of an encounter, as the summary step plans it: the
 * turns it covers, in reading order, and the bounds it spans.
 */
export class SummaryBlockPlan {
    public constructor(
        public readonly index: number,
        public readonly turns: readonly SpeechTurn[],
    ) {}

    public getEndTime(): number {
        return this.turns[this.turns.length - 1]?.endTime ?? 0;
    }

    public getStartTime(): number {
        return this.turns[0]?.startTime ?? 0;
    }
}
