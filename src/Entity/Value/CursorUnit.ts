/**
 * CursorUnit - the unit of a QueueItem cursor (processingOffset): milliseconds
 * of stream for the pass steps (vad), the segment index for the
 * per-segment steps (plan, asr), the turn index for the per-turn steps
 * (prosody), the clip index for diarization and the block index for the
 * session summary.
 */
export enum CursorUnit {
    Ms = 'ms',
    SegmentIndex = 'segmentIndex',
    TurnIndex = 'turnIndex',
    ClipIndex = 'clipIndex',
    BlockIndex = 'blockIndex',
}
