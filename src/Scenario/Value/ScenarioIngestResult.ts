/** How one ingestion run ended: stopped at a session boundary, or every requested session queued. */
export class ScenarioIngestResult {
    public constructor(
        public readonly isPaused: boolean,
        public readonly nbIngestedSessions: number,
    ) {}
}
