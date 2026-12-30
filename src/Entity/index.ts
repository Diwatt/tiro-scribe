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
import { TranscriptChunk } from './TranscriptChunk';
import { Transcription } from './Transcription';
import { TranscriptSearchToken } from './TranscriptSearchToken';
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
    TranscriptChunk,
    TranscriptSearchToken,
];

export { VoiceFrame } from './ProsodyMetrics';
export { SpeechTurn } from './SpeechTurn';
export { ActivityStatus } from './Value/ActivityStatus';
export { CursorUnit } from './Value/CursorUnit';
export { DetectedSpeakerProfile } from './Value/DetectedSpeakerProfile';
export { DownloadQueueStatus } from './Value/DownloadQueueStatus';
export { EncounterStatus } from './Value/EncounterStatus';
export type { EncounterSubject } from './Value/EncounterSubject';
export { EncounterSubjectVerdict } from './Value/EncounterSubjectVerdict';
export { EntityType } from './Value/EntityType';
export { ExecutionMode } from './Value/ExecutionMode';
export { Float32VectorCodec } from './Value/Float32VectorCodec';
export { MeasuredSpeechEvidence } from './Value/MeasuredSpeechEvidence';
export { NamedSubject } from './Value/NamedSubject';
export { NumberedSubject } from './Value/NumberedSubject';
export { PipelineStage } from './Value/PipelineStage';
export { QueueItemStatus } from './Value/QueueItemStatus';
export { RecoveryStatus } from './Value/RecoveryStatus';
export { Speaker } from './Value/Speaker';
export { StepKey } from './Value/StepKey';
export { SummaryBlock } from './Value/SummaryBlock';
export { TranscriptionTiming } from './Value/TranscriptionTiming';
export { TurnProsodyMeasure } from './Value/TurnProsodyMeasure';
export { VadProbabilityTrack } from './Value/VadProbabilityTrack';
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
    TranscriptChunk,
    Transcription,
    TranscriptSearchToken,
    TurnProsodyMetrics,
};
