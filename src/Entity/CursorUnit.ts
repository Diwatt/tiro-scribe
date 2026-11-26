/**
 * CursorUnit - the unit of a QueueItem cursor (processingOffset): milliseconds
 * of stream for the pass steps (vad, prosody), the segment index for the
 * per-segment steps (plan, asr) and the clip index for diarization.
 */
export enum CursorUnit {
    Ms = 'ms',
    SegmentIndex = 'segmentIndex',
    ClipIndex = 'clipIndex',
}
