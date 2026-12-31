/**
 * Exception exports
 * Centralized export point for all exceptions and error types
 */

export { ApiClientException } from './ApiClientException';
export { AsrException } from './AsrException';
export { DatabaseException } from './DatabaseException';
export { DependencyResolutionException } from './DependencyResolutionException';
export { EmbeddingException } from './EmbeddingException';
export { EncounterNotFoundException } from './EncounterNotFoundException';
export { ErrorMessage } from './ErrorMessage';
export { ExecuTorchException } from './ExecuTorchException';
export { HardwareVerifierException } from './HardwareVerifierException';
export { InferenceModelDownloaderException } from './InferenceModelDownloaderException';
export { InsufficientMemoryException } from './InsufficientMemoryException';
export { InvalidDimensionException } from './InvalidDimensionException';
export { InvalidKeyfileException } from './InvalidKeyfileException';
export { InvalidMasterKeyException } from './InvalidMasterKeyException';
export { InvalidMemorableLabelException } from './InvalidMemorableLabelException';
export { LlmException } from './LlmException';
export { DownloadNetworkRefusal, ModelDownloadBlockedException } from './ModelDownloadBlockedException';
export { ModelUnavailableException } from './ModelUnavailableException';
export { NoActiveRecordingException } from './NoActiveRecordingException';
export { NoActiveTherapistException } from './NoActiveTherapistException';
export { PatientNotFoundException } from './PatientNotFoundException';
export { PipelineException } from './PipelineException';
export { PitchException } from './PitchException';
export { RecordingFilePathNotAvailableException } from './RecordingFilePathNotAvailableException';
export { RecordingPermissionException } from './RecordingPermissionException';
export { RecordingTooShortException } from './RecordingTooShortException';
export { RouteParameterMissingException } from './RouteParameterMissingException';
export { SharingUnavailableException } from './SharingUnavailableException';
export { SpeakerIdException } from './SpeakerIdException';
export { SpeakerVectorExtractionException } from './SpeakerVectorExtractionException';
export { SpectrogramException } from './SpectrogramException';
export { SystemVerifierException } from './SystemVerifierException';
export { TiroScribeException } from './TiroScribeException';
export { UnsupportedCapabilityException } from './UnsupportedCapabilityException';
export { VadException } from './VadException';
export { VaultAlreadyPresentException } from './VaultAlreadyPresentException';

export { VectorLengthMismatchException } from './VectorLengthMismatchException';
export { VoiceCalibrationException } from './VoiceCalibrationException';
export { VoiceCalibrationIssue } from './VoiceCalibrationIssue';
