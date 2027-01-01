import type { SegmentPlace } from './SegmentPlace';

/** StepJobTiming - the timing of the last job a step ran, for the throttle's
 * finished-job report: an ASR segment carries its place in the plan and its
 * durations; a step without segment timing answers nulls. */
export class StepJobTiming {
    public constructor(
        public readonly encounterUuid: string | null,
        public readonly place: SegmentPlace,
        public readonly audioDurationMs: number | null,
        public readonly transcribeMs: number | null,
        public readonly rtf: number | null,
    ) {}
}
