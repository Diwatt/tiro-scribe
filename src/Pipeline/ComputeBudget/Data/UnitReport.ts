/** Duration and outcome of one executed unit, recorded at the report. */
export class UnitReport {
    private constructor(
        public readonly durationMs: number,
        public readonly succeeded: boolean,
    ) {}

    public static create(durationMs: number, succeeded: boolean): UnitReport {
        return new UnitReport(durationMs, succeeded);
    }
}
