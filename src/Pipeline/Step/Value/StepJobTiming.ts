/** StepJobTiming - the timing of the last job a step ran, for the throttle's
 * finished-job report: an ASR segment carries its index, plan size and
 * durations; a step without segment timing answers nulls. */
export class StepJobTiming {
    public constructor(
        public readonly encounterUuid: string | null,
        public readonly segmentIndex: number | null,
        public readonly totalSegments: number | null,
        public readonly isInterior: boolean,
        public readonly shortInteriorWarn: boolean,
        public readonly audioDurationMs: number | null,
        public readonly transcribeMs: number | null,
        public readonly rtf: number | null,
    ) {}
}
