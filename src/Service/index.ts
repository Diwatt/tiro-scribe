// Service barrel – prefer importing from `@/Service` instead of
// file-relative paths.  Only stable public APIs should be re-exported here.

export { VoiceCalibrator } from '../InferenceModel/SpeakerRecognition/VoiceCalibrator';
export { EncounterRecorder } from './EncounterRecorder';
export { NativeNotificationPermissionRequester } from './NativeNotificationPermissionRequester';
export { NotificationPermissionAnswer } from './NotificationPermissionAnswer';
export type { NotificationPermissionRequester } from './NotificationPermissionRequester';
export { TherapistVoiceReferenceLoader } from './TherapistVoiceReferenceLoader';
