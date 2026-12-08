/**
 * SpeakerOverlap - how much one dated text job overlaps one speaker label:
 * the overlapped duration and the confidence it carries (overlap duration ×
 * the phrase speaker's confidence). Internal aggregation job of the
 * SpeakerTimeline majority vote.
 */
export class SpeakerOverlap {
    public constructor(
        public readonly overlapMs: number,
        public readonly weightedConfidence: number,
    ) {}
}
