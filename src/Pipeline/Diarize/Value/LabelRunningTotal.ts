/**
 * LabelRunningTotal - the running totals one speaker label accumulates over a
 * dated text job's phrases: the overlapped duration, the confidence carried
 * (overlap × the phrase's confidence) and the Ward margin carried (overlap ×
 * the phrase's margin). The vote's accumulation row.
 */
export class LabelRunningTotal {
    public constructor(
        public readonly overlapMs: number,
        public readonly weightedConfidence: number,
        public readonly weightedMargin: number,
    ) {}
}
