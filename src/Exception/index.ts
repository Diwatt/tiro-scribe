/**
 * Exception exports
 * Centralized export point for all exceptions and error types
 */

export { ApiClientException } from './ApiClientException';
export { AsrException } from './AsrException';
export { DatabaseException, NoActiveTherapistException } from './DatabaseException';
export { DecoratorException, MULTIPLE_DECORATORS_NOT_SUPPORTED } from './DecoratorException';
export { DependencyResolutionException } from './DependencyResolutionException';
export { EncounterNotFound } from './EncounterNotFound';
export { ExecuTorchException } from './ExecuTorchException';
export { FileOperationError } from './FileOperationError';
export { HardwareGuardException } from './HardwareGuardException';
export { InferenceModelDownloaderException } from './InferenceModelDownloaderException';
export { InsufficientMemoryException } from './InsufficientMemoryException';
export { InvalidAudioFormatError } from './InvalidAudioFormatError';
export { InvalidDimensionError } from './InvalidDimensionError';
export { InvalidKeyfileException } from './InvalidKeyfileException';
export { InvalidMasterKeyException } from './InvalidMasterKeyException';
export { DownloadNetworkRefusal, ModelDownloadBlockedException } from './ModelDownloadBlockedException';
export { ModelUnavailableException } from './ModelUnavailableException';
export { NoActiveRecordingError, RecordingFilePathNotAvailableError } from './NoActiveRecordingError';
export { NoActiveSubscriptionError } from './NoActiveSubscriptionError';
export { PatientNotFoundException } from './PatientNotFoundException';
export { PipelineException } from './PipelineException';
export { PitchException } from './PitchException';
export type { RecordingError } from './RecordingError';
export { RecordingErrorType } from './RecordingErrorType';
export { RecordingPermissionError } from './RecordingPermissionError';
export { RecordingUriUnavailableError } from './RecordingUriUnavailableError';
export { SpeakerIdException } from './SpeakerIdException';
export { SpeakerVectorExtractionException } from './SpeakerVectorExtractionException';
export { SpectrogramException } from './SpectrogramException';
export { SystemVerifierException } from './SystemVerifierException';
export { TiroScribeException } from './TiroScribeException';
export { TranscriptionNotImplementedError } from './TranscriptionNotImplementedError';
export { UnsupportedCapabilityException } from './UnsupportedCapabilityException';
export { VadException } from './VadException';
export { VaultAlreadyPresentException } from './VaultAlreadyPresentException';
export { VaultInaccessibleException } from './VaultInaccessibleException';
export { VaultRestoreException, VaultRestoreFailure } from './VaultRestoreException';
export { VectorLengthMismatchError } from './VectorLengthMismatchError';
export { VoiceCalibrationException } from './VoiceCalibrationException';
export { VoiceCalibrationIssue } from './VoiceCalibrationIssue';
