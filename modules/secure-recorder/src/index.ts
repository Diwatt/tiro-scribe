// Public API types

export { DecryptedStreamReader } from './DecryptedStreamReader';
export { ErrorCode } from './ErrorCode';
export { LivePcmStreamReader } from './LivePcmStreamReader';
export { RecorderState } from './RecorderState';
// Public API classes
// Default export (for backward compatibility)
export { SecureRecorder, SecureRecorder as default } from './SecureRecorder';
export type { DecryptedChunk, RecordingStatus } from './SecureRecorderModule';
export type { LivePcmChunk } from './Type/LivePcmChunk';
export { StopReason } from './StopReason';
export type { SecureRecorderError, RecordedAudio } from './Type';
