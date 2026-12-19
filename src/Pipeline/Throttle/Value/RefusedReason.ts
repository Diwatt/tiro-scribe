/** Why a permission was refused: reason values serve the logs only, never a decision. */
export enum RefusedReason {
    RecordingInProgress = 'recording-in-progress',
    GentleDuringRecordingDisabled = 'gentle-during-recording-disabled',
}
