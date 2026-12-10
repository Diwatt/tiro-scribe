import type { LlmArbitrationGroup } from './LlmArbitrationGroup';

/**
 * LlmArbitrationSplit - the uncertain turns grouped for the LLM arbitration: the
 * chronological groups and how many candidates the token budget left out.
 */
export class LlmArbitrationSplit {
    public constructor(
        public readonly groups: readonly LlmArbitrationGroup[],
        public readonly excludedTurns: number,
    ) {}
}
