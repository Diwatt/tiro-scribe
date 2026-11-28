/**
 * Voice calibration issue types
 * Enum for the structured reasons a calibration sample is rejected: the
 * onboarding UI maps each one to its own retry invitation.
 */
export enum VoiceCalibrationIssue {
    SilentSample = 'silent_sample',
    SaturatedSample = 'saturated_sample',
    SpeechTooShort = 'speech_too_short',
    DegenerateVector = 'degenerate_vector',
}
