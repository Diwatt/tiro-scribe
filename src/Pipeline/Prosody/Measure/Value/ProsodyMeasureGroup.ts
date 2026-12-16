/** Acoustic group of a prosody measure: measures of distinct groups evolve
 * independently, so a joint shift must cover at least two of them. */
export enum ProsodyMeasureGroup {
    Intensity = 'intensity',
    Latency = 'latency',
    Pitch = 'pitch',
    Temporal = 'temporal',
}
