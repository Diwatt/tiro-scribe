/** Duration and outcome of one executed job, recorded at the report. */
export class JobReport {
    public constructor(
        public readonly durationMs: number,
        public readonly succeeded: boolean,
    ) {}
}
