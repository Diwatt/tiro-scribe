/** SegmentPlanTuningEvent - one packing pass over the vad phrases: how many
 * phrases became how many ASR windows, their size spread, and how many of
 * them are short interior windows. */
export class SegmentPlanTuningEvent {
    public readonly type = 'segment_plan';

    public constructor(
        public readonly encounterUuid: string,
        public readonly nbPhrases: number,
        public readonly nbSegments: number,
        public readonly minWindowMs: number,
        public readonly medianWindowMs: number,
        public readonly maxWindowMs: number,
        public readonly nbShortInterior: number,
    ) {}
}
