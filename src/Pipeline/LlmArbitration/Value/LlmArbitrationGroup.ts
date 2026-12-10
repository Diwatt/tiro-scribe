import type { LlmArbitrationTurn } from './LlmArbitrationTurn';

/**
 * LlmArbitrationGroup - the turns one request carries, in reading order, each
 * with its own motive: consecutive groups share their last three turns, so no
 * short exchange is ever cut on a boundary.
 */
export class LlmArbitrationGroup {
    public constructor(
        public readonly turns: readonly LlmArbitrationTurn[],
        public readonly endIndex: number,
        public readonly startIndex: number,
    ) {}

    /** The turns the LLM may relabel: the zero-false-flip guard. */
    public getCandidates(): readonly LlmArbitrationTurn[] {
        return this.turns.filter((turn) => turn.isCandidate());
    }
}
