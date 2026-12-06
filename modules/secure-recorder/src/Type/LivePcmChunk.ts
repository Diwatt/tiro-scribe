/**
 * One item pulled from the native live pcm absorber.
 *
 * "samples" carries a capture lot with its absolute start sample (the session
 * sample counter); "gap" marks a sample range the live consumer never received
 * (queue saturation) and replays from the encrypted recording; "idle" means
 * the queue is empty; "ended" means the session finished and the queue emptied.
 */
export interface LivePcmChunk {
    kind: 'samples' | 'gap' | 'idle' | 'ended';
    startSample?: number;
    nbSamples?: number;
    data?: Uint8Array;
}
