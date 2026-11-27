// Service barrel – prefer importing from `@/Service` instead of
// file-relative paths.  Only stable public APIs should be re-exported here.

export { BiocodeFactory } from '../InferenceModel/SpeakerRecognition/BiocodeFactory';
export { VoiceCalibrator } from '../InferenceModel/SpeakerRecognition/VoiceCalibrator';
export { EncounterRecorder } from './EncounterRecorder';
export { NotificationPermission, NotificationPermissionAnswer } from './NotificationPermission';
export { TherapistEnrollment } from './TherapistEnrollment';
