/** What the voice calibration UI currently shows (onboarding step and settings page). */
export enum CalibrationStatus {
    Downloading = 'downloading',
    NeedsPermission = 'needsPermission',
    Processing = 'processing',
    Ready = 'ready',
    AwaitingFarCapture = 'awaitingFarCapture',
    RecordingClose = 'recordingClose',
    RecordingFar = 'recordingFar',
}
