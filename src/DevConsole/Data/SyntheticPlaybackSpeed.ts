/** Playback speed of one synthetic replay: real time (live-pipeline bench)
 * or ten times faster (E2E-style runs). The value feeds the native pacer. */
export enum SyntheticPlaybackSpeed {
    RealTime = 1,
    Accelerated = 10,
}
