/** Duration and outcome of one executed unit, recorded at the report. */
export class UnitReport {
    public constructor(
        public readonly durationMs: number,
        public readonly succeeded: boolean,
    ) {}
}
