import type { SpeechTurn } from '@/Entity/SpeechTurn';

/**
 * SummaryBlockPlan - one block of an encounter, as the summary step plans it: the
 * turns it covers, in reading order, and the bounds it spans. The prompt
 * numbers the turns from 1 inside the block, so a citation never leaks a
 * transcript-wide index into the model.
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

    /** The turn a 1-based citation points at, null when the model invented the
     * number or cited outside the block. */
    public getTurnAt(number: number): SpeechTurn | null {
        return this.turns[number - 1] ?? null;
    }
}
