import type { LlmArbitrationCandidate } from './LlmArbitrationCandidate';

/**
 * LlmArbitrationGroup - the turns one arbitration request carries: the candidate
 * turns it covers and the first and last turn it includes (context included).
 */
export class LlmArbitrationGroup {
    public constructor(
        public readonly candidates: readonly LlmArbitrationCandidate[],
        public readonly endIndex: number,
        public readonly startIndex: number,
    ) {}

    /** The same group grown over one more candidate, ending at `endIndex`. */
    public withCandidate(candidate: LlmArbitrationCandidate, endIndex: number): LlmArbitrationGroup {
        return new LlmArbitrationGroup([...this.candidates, candidate], endIndex, this.startIndex);
    }
}
