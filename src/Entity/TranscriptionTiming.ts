/** When queued encounters may be processed. Persisted on the therapist row;
 * the queue writes the matching execution mode on each new item. */
export enum TranscriptionTiming {
    AsSoonAsPossible = 'asap',
    Charging = 'charging',
    ChargingAtNight = 'night',
}
