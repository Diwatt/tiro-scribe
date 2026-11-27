/** Who speaks in a transcript line: the therapist (right, enrolled voice
 * reference) or the patient (left) - every non-therapist voice groups as the
 * patient, including the turns the diarization has not labelled yet. */
export enum Speaker {
    Patient = 'patient',
    Therapist = 'therapist',
}
