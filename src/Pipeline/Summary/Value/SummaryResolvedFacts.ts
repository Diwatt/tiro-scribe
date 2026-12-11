import type { SummaryFact } from '@/Entity/SummaryFact';

/** The facts a reply resolved, and how many the reply had to drop: an invented
 * citation, an out-of-range turn or a degenerate sentence. */
export class SummaryResolvedFacts {
    public constructor(
        public readonly facts: readonly SummaryFact[],
        public readonly nbRejectedFacts: number,
    ) {}
}
