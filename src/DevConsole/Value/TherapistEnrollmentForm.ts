/** Raw enrollment form inputs of the Psy tab, kept as typed: no parse, no validation. */
export class TherapistEnrollmentForm {
    public constructor(
        public readonly recordingPath: string = '',
        public readonly farRecordingPath: string = '',
        public readonly segmentStartInput: string = '',
        public readonly segmentEndInput: string = '',
    ) {}
}
