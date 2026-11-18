/**
 * CursorUnit - the unit of a QueueItem cursor (processingOffset): milliseconds
 * of stream for the pass steps (vad, prosody), the window index for the
 * per-window steps (plan, asr) and the clip index for diarization.
 */
export enum CursorUnit {
    Ms = 'ms',
    WindowIndex = 'windowIndex',
    ClipIndex = 'clipIndex',
}
