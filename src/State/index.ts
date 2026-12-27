// State barrel – prefer importing from `@/State` instead of
// file-relative paths.  Only stable public APIs should be re-exported here.

export { AudioRecording, useAudioRecording } from './Encounter/AudioRecording';
export { ActivityStatus, GlobalActivityStatus } from './Activity/GlobalActivityStatus';