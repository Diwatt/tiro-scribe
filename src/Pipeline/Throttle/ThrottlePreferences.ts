/**
 * ThrottlePreferences - the user-facing settings the throttle policy reads.
 * Gentle during a recording ships disabled: it only activates once the
 * activation criterion is validated on the target device (a real ten-minute
 * recording under a Gentle treatment with zero missing samples).
 */
export interface ThrottlePreferences {
    isGentleDuringRecordingEnabled(): boolean;
}
