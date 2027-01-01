/**
 * Central re-export of all custom repository classes.
 * MikroORM resolves them via the entity schemas' `repository: () => XRepository` declaration.
 * Add a re-export here when you add a new custom repository.
 */

export { AdaptiveDutyCycleCalibrationRepository } from './AdaptiveDutyCycleCalibrationRepository';
export { AsrSegmentRepository } from './AsrSegmentRepository';
export { EncounterAcousticQualityRepository } from './EncounterAcousticQualityRepository';
export { EncounterNoteRepository } from './EncounterNoteRepository';
export { EncounterRepository } from './EncounterRepository';
export { EncounterVadTrackRepository } from './EncounterVadTrackRepository';
export { ModelDownloadTaskRepository } from './ModelDownloadTaskRepository';
export { PatientRepository } from './PatientRepository';
export { QueueItemRepository } from './QueueItemRepository';
export { SpeechTrackStatementRepository } from './SpeechTrackStatementRepository';
export { SpokenPhraseRepository } from './SpokenPhraseRepository';
export { StepDurationCalibrationRepository } from './StepDurationCalibrationRepository';
export { TherapistRepository } from './TherapistRepository';
export { TranscriptChunkRepository } from './TranscriptChunkRepository';
export { TurnProsodyRecordRepository } from './TurnProsodyRecordRepository';
export { LexicalSearchScope } from './Value/LexicalSearchScope';
export { PatientCandidate } from './Value/PatientCandidate';
export { TranscriptChunkMatch } from './Value/TranscriptChunkMatch';
