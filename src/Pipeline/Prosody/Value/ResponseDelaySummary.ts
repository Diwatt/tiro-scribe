/** The response delay samples of one encounter: median and p90 in milliseconds. */
export class ResponseDelaySummary {
    public constructor(
        public readonly medianMs: number,
        public readonly p90Ms: number,
        public readonly nbSamples: number,
    ) {}
}
