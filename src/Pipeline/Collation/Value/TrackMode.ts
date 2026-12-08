/**
 * TrackMode - what one native engine can publish, as the hardware matrix of
 * docs/LIVE_PIPELINE.md § 5 measured it: word timings and confidences, timings
 * only, or nothing at all on this device. The capability belongs to the track,
 * never to the session: two engines on the same phone do not share it.
 */
export enum TrackMode {
    Complete = 'complete',
    Partial = 'partial',
    Absent = 'absent',
}
