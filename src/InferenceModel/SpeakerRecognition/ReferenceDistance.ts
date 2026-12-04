/**
 * The two therapist enrollment capture distances: the therapist records once
 * close to the phone (~30 cm) and once across the room (~2 m, cabinet
 * conditions). Each capture stays its own raw 512-d reference; the
 * diarization naming compares session centroids against both.
 */
export enum ReferenceDistance {
    Close = 'close',
    Far = 'far',
}
