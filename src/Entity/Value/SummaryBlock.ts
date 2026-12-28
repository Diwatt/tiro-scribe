/**
 * SummaryBlock - what one map call produced for one block of the encounter: the
 * free-text summary of that excerpt. Persisted as one JSON entry of
 * EncounterSummary, one entry per block, so a killed run resumes at the first
 * block it never summarized.
 */
export class SummaryBlock {
    public constructor(
        public readonly index: number,
        public readonly startTime: number,
        public readonly endTime: number,
        public readonly text: string,
    ) {}
}
