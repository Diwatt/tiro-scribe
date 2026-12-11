import type { SummaryFact } from './SummaryFact';

/**
 * SummaryBlock - what one map call produced for one block of the encounter: its
 * themes and its facts, each fact carrying the turn it cites. Persisted as one
 * JSON entry of EncounterSummary, one entry per block, so a killed run resumes at
 * the first block it never summarized.
 */
export class SummaryBlock {
    public constructor(
        public readonly index: number,
        public readonly startTime: number,
        public readonly endTime: number,
        public readonly themes: readonly string[],
        public readonly facts: readonly SummaryFact[],
    ) {}
}
