/**
 * SegmentPlace - where one transcribed ASR segment sits in its encounter's
 * plan: its index, the plan size, whether it is interior, and whether a short
 * interior one warns so the packing tuning can be measured before it is touched.
 */
export class SegmentPlace {
    public constructor(
        public readonly segmentIndex: number | null,
        public readonly totalSegments: number | null,
        public readonly isInterior: boolean,
        public readonly shortInteriorWarn: boolean,
    ) {}
}
