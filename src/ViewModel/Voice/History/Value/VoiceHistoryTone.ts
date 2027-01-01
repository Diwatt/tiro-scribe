/** What one dot of the voice history says about its encounter. */
export enum VoiceHistoryTone {
    /** Outside the habit. */
    Changed = 'changed',
    /** Outside every earlier value before the habit exists: to confirm. */
    Different = 'different',
    /** Poorly recorded, left out of every comparison. */
    Excluded = 'excluded',
    Usual = 'usual',
}
