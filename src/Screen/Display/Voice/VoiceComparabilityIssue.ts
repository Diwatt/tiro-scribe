/** Why an encounter is not compared with the patient's habit. */
export enum VoiceComparabilityIssue {
    NoisyRoom = 'noisyRoom',
    UnmeasurableNoiseFloor = 'unmeasurableNoiseFloor',
    NotEnoughSpeech = 'notEnoughSpeech',
    OtherDevice = 'otherDevice',
}
