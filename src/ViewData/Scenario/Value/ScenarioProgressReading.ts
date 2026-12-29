/** What the scenario loader shows while one session is ingested: guest, session, pipeline step and elapsed time. */
export class ScenarioProgressReading {
    public constructor(
        public readonly sessionLabel: string,
        public readonly stepLabel: string | null,
        public readonly elapsedLabel: string,
    ) {}
}
