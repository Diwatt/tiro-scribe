/** The encounter timeline measured from the encounter and its attributed turns. */
export class EncounterTimeline {
    public constructor(
        public readonly durationMs: number,
        public readonly spokenMs: number,
    ) {}
}
