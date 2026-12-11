import type { SummaryBlock } from '@/Entity/SummaryBlock';

/** What one raw model answer parsed into: the block, and how many facts it had
 * to drop (invented citation, out-of-range turn, degenerate text). */
export class SummaryParseResult {
    public constructor(
        public readonly block: SummaryBlock,
        public readonly nbRejectedFacts: number,
    ) {}
}
