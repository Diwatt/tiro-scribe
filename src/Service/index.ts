// Service barrel – prefer importing from `@/Service` instead of
// file-relative paths.  Only stable public APIs should be re-exported here.

export { VoiceCalibrator } from '../InferenceModel/SpeakerRecognition/VoiceCalibrator';
export { BiometricKindReader } from './BiometricKindReader';
export { DeviceModelReader } from './DeviceModelReader';
export { DeviceRequirementReader } from './DeviceRequirementReader';
export { DeviceSettingsOpener } from './DeviceSettingsOpener';
export { EncounterRecorder } from './EncounterRecorder';
export { EncryptedAudioPresence } from './EncryptedAudioPresence';
export { MicrophoneRouteKind, MicrophoneRouteReader } from './MicrophoneRouteReader';
export { NativeNotificationPermissionRequester } from './NativeNotificationPermissionRequester';
export { NotificationPermissionAnswer } from './NotificationPermissionAnswer';
export type { NotificationPermissionRequester } from './NotificationPermissionRequester';
export { PatientChunkVectorLoader } from './PatientChunkVectorLoader';
export { PseudonymPrompt } from './PseudonymPrompt';
export { PseudonymSuggester } from './PseudonymSuggester';
export { TherapistVoiceReferenceLoader } from './TherapistVoiceReferenceLoader';
export { ChunkVector } from './Value/ChunkVector';
