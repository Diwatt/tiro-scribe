/**
 * StepKey - the persisted processing steps of one encounter recording,
 * in dependency order (docs/plan-pipeline-live-differe.md § 1). The scheduler
 * runs one QueueItem per (encounter, step); prosody and diarize/speakers have
 * no runner yet and are never queued. The keys are the persisted QueueItem
 * values (plain text, freeze-free): a new step key never needs a migration.
 */
export enum StepKey {
    Record = 'record',
    Vad = 'vad',
    Prosody = 'prosody',
    Segmenting = 'segmenting',
    Asr = 'asr',
    Diarize = 'diarize',
    Speakers = 'speakers',
}
