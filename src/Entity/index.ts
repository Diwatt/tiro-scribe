import type { Options } from '@mikro-orm/core';
import { AdaptiveDutyCycleCalibration } from './AdaptiveDutyCycleCalibration';
import { AsrSegment } from './AsrSegment';
import { DownloadQueue } from './DownloadQueue';
import { Encounter } from './Encounter';
import { EncounterAcousticQuality } from './EncounterAcousticQuality';
import { EncounterSummary } from './EncounterSummary';
import { EncounterVadTrack } from './EncounterVadTrack';
import { Patient } from './Patient';
import { ProsodyMetrics } from './ProsodyMetrics';
import { QueueItem } from './QueueItem';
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
    EncounterAcousticQuality,
    EncounterVadTrack,
    TurnProsodyMetrics,
    AdaptiveDutyCycleCalibration,
];

export { CursorUnit } from './CursorUnit';
export { DetectedSpeakerProfile } from './DetectedSpeakerProfile';
export { DownloadQueueStatus } from './DownloadQueueStatus';
export { EncounterStatus } from './EncounterStatus';
export { EntityType } from './EntityType';
export { ExecutionMode } from './ExecutionMode';
export { MeasuredSpeechEvidence } from './MeasuredSpeechEvidence';
export { PipelineStage } from './PipelineStage';
export { VoiceFrame } from './ProsodyMetrics';
export { QueueItemStatus } from './QueueItemStatus';
export { RecoveryStatus } from './RecoveryStatus';
export { SpeechTurn } from './SpeechTurn';
export { StepKey } from './StepKey';
export { SummaryBlock } from './SummaryBlock';
export { TranscriptionTiming } from './TranscriptionTiming';
export { TurnProsodyMeasure } from './TurnProsodyMeasure';
export {
    AdaptiveDutyCycleCalibration,
    AsrSegment,
    DownloadQueue,
    Encounter,
    EncounterAcousticQuality,
    EncounterSummary,
    EncounterVadTrack,
    Patient,
    ProsodyMetrics,
    QueueItem,
    SpeechTrackStatement,
    SpokenPhrase,
    Therapist,
    Transcription,
    TurnProsodyMetrics,
};
