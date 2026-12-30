/** RecordingReadiness - the recording gate the home, the pre-encounter sheet
 * and the recording screen consult before opening a capture. */
export interface RecordingReadiness {
    /** Recording stays blocked until every required model is installed. */
    isRecordingBlocked(): boolean;
}
