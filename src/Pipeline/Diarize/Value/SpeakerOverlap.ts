/**
 * SpeakerOverlap - how much one dated text job overlaps one speaker label:
 * the overlapped duration, the confidence it carries (overlap duration × the
 * phrase speaker's confidence) and, when the phrases carried one, the Ward
 * margin they were measured with. Internal aggregation row of the SpeakerVote.
 */
export class SpeakerOverlap {
    public constructor(
        public readonly overlapMs: number,
        public readonly weightedConfidence: number,
        public readonly marginOverlapMs: number,
        public readonly weightedMargin: number,
    ) {}
}
