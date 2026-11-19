/** Duration and outcome of one executed unit, recorded at the report. */
export class ComputeBudgetReport {
    private constructor(
        public readonly durationMs: number,
        public readonly succeeded: boolean,
    ) {}

    public static create(durationMs: number, succeeded: boolean): ComputeBudgetReport {
        return new ComputeBudgetReport(durationMs, succeeded);
    }
}
