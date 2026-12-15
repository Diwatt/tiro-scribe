/** Acoustic family of a prosody measure: measures of distinct families evolve
 * independently, so a joint shift must span at least two of them. */
export enum ProsodyMeasureFamily {
    Intensity = 'intensity',
    Latency = 'latency',
    Pitch = 'pitch',
    Temporal = 'temporal',
}
