/**
 * StepKey - the persisted processing steps of one encounter recording,
 * in dependency order (docs/plan-pipeline-live-differe.md § 1). The scheduler
 * runs one QueueItem per (encounter, step). The keys are the persisted QueueItem
 * values (plain text, freeze-free): a new step key never needs a migration.
 */
export enum StepKey {
    Record = 'record',
    Vad = 'vad',
    Prosody = 'prosody',
    AsrSegmentPlanning = 'asr-segment-planning',
    Asr = 'asr',
    /** The legacy keys of the pre-step diarization passes: never queued, kept
     * because the values are persisted (freeze-free rule). */
    Diarize = 'diarize',
    Speakers = 'speakers',
    SpeakerAttribution = 'speaker-attribution',
    EmbeddingIndex = 'embedding-index',
    EncounterSummary = 'encounter-summary',
}
