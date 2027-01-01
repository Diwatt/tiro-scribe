/**
 * CursorUnit - the unit of a QueueItem cursor (processingOffset): ms of stream
 * for the pass steps (vad), segment index for plan/asr, turn index for prosody,
 * clip index for diarization and block index for the session summary.
 */
export enum CursorUnit {
    Ms = 'ms',
    SegmentIndex = 'segmentIndex',
    TurnIndex = 'turnIndex',
    ClipIndex = 'clipIndex',
    BlockIndex = 'blockIndex',
}
