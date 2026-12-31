import type { Options } from '@mikro-orm/core';
import { AdaptiveDutyCycleCalibration } from './AdaptiveDutyCycleCalibration';
import { AsrSegment } from './AsrSegment';
import { Encounter } from './Encounter';
import { EncounterAcousticQuality } from './EncounterAcousticQuality';
import { EncounterSummary } from './EncounterSummary';
import { EncounterVadTrack } from './EncounterVadTrack';
import { ModelDownloadTask } from './ModelDownloadTask';
import { Patient } from './Patient';
import { QueueItem } from './QueueItem';
import { SpeechTrackStatement } from './SpeechTrackStatement';
import { SpokenPhrase } from './SpokenPhrase';
import { StepDurationCalibration } from './StepDurationCalibration';
import { Therapist } from './Therapist';
import { TranscriptChunk } from './TranscriptChunk';
import { Transcription } from './Transcription';
import { TranscriptSearchToken } from './TranscriptSearchToken';
import { TurnProsodyRecord } from './TurnProsodyRecord';

// Wall-clock dates are Dayjs (UTC), converted to ISO only at boundaries; in-recording times are ms from start.

/** All MikroORM entity classes, consumed by Database.initialize(). */
export const ENTITY_CLASSES: Options['entities'] = [
    Therapist,
    Encounter,
    Patient,
    QueueItem,
    ModelDownloadTask,
    Transcription,
    SpokenPhrase,
    SpeechTrackStatement,
    AsrSegment,
    EncounterSummary,
    EncounterAcousticQuality,
    EncounterVadTrack,
    TurnProsodyRecord,
    AdaptiveDutyCycleCalibration,
    StepDurationCalibration,
    TranscriptChunk,
    TranscriptSearchToken,
];

export { SpeechTurn } from './SpeechTurn';
export { StepDurationCalibration } from './StepDurationCalibration';
export { ActivityStatus } from './Value/ActivityStatus';
export { CursorUnit } from './Value/CursorUnit';
export type { EncounterPatient } from './Value/EncounterPatient';
export { EncounterPatientVerdict } from './Value/EncounterPatientVerdict';
export { EncounterStatus } from './Value/EncounterStatus';
export { ExecutionMode } from './Value/ExecutionMode';
export { Float32VectorCodec } from './Value/Float32VectorCodec';
export { MeasuredSpeechEvidence } from './Value/MeasuredSpeechEvidence';
export { ModelDownloadTaskStatus } from './Value/ModelDownloadTaskStatus';
export { NamedPatient } from './Value/NamedPatient';
export { NumberedPatient } from './Value/NumberedPatient';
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
    Encounter,
    EncounterAcousticQuality,
    EncounterSummary,
    EncounterVadTrack,
    ModelDownloadTask,
    Patient,
    QueueItem,
    SpeechTrackStatement,
    SpokenPhrase,
    Therapist,
    TranscriptChunk,
    Transcription,
    TranscriptSearchToken,
    TurnProsodyRecord,
};
