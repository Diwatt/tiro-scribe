import type { LlmArbitrationCandidate } from './LlmArbitrationCandidate';

/**
 * LlmArbitrationCandidateIndex - one candidate and its position in the turn list,
 * so the window builder never re-searches what it already classified.
 */
export class LlmArbitrationCandidateIndex {
    public constructor(
        public readonly candidate: LlmArbitrationCandidate,
        public readonly index: number,
    ) {}
}
