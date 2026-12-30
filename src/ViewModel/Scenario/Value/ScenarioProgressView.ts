/** What the scenario loader shows while one session is ingested: guest, session and elapsed time. */
export class ScenarioProgressView {
    public constructor(
        public readonly sessionLabel: string,
        public readonly elapsedLabel: string,
    ) {}
}
