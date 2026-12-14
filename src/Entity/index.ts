import type { Options } from '@mikro-orm/core';
import { AsrSegment } from './AsrSegment';
import { DownloadQueue } from './DownloadQueue';
import { Encounter } from './Encounter';
import { Patient } from './Patient';
import { ProsodyMetrics } from './ProsodyMetrics';
import { QueueItem } from './QueueItem';
import { EncounterSummary } from './EncounterSummary';
import { SpeechTrackStatement } from './SpeechTrackStatement';
import { SpokenPhrase } from './SpokenPhrase';
import { Therapist } from './Therapist';
import { Transcription } from './Transcription';
import { TurnProsodyMetrics } from './TurnProsodyMetrics';

// Wall-clock dates are Dayjs (UTC), converted to ISO only at boundaries; in-recording times are ms from start.

/** All MikroORM entity classes, consumed by Database.initialize(). */
export const ENTITY_CLASSES: Options['entities'] = [
    Therapist,
    Encounter,
    Patient,
    QueueItem,
    DownloadQueue,
    Transcription,
    ProsodyMetrics,
    SpokenPhrase,
    SpeechTrackStatement,
    AsrSegment,
    EncounterSummary,
    TurnProsodyMetrics,
];

export { CursorUnit } from './CursorUnit';
export { DetectedSpeakerProfile } from './DetectedSpeakerProfile';
export { DownloadQueueStatus } from './DownloadQueueStatus';
export { EncounterStatus } from './EncounterStatus';
export { EntityType } from './EntityType';
export { ExecutionMode } from './ExecutionMode';
export { PipelineStage } from './PipelineStage';
export { VoiceFrame } from './ProsodyMetrics';
export { QueueItemStatus } from './QueueItemStatus';
export { RecoveryStatus } from './RecoveryStatus';
export { MeasuredSpeechEvidence } from './MeasuredSpeechEvidence';
export { SpeechTurn } from './SpeechTurn';
export { StepKey } from './StepKey';
export { SummaryBlock } from './SummaryBlock';
export { TranscriptionTiming } from './TranscriptionTiming';
export {
    AsrSegment,
    DownloadQueue,
    Encounter,
    Patient,
    ProsodyMetrics,
    QueueItem,
    SpeechTrackStatement,
    SpokenPhrase,
    Therapist,
    Transcription,
    EncounterSummary,
    TurnProsodyMetrics,
};
