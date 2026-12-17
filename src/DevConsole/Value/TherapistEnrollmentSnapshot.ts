import type { ConsoleNotification } from './ConsoleNotification';

/** Observable state of {@link TherapistEnrollmentState}: the form inputs are kept raw, as typed. */
export class TherapistEnrollmentSnapshot {
    public constructor(
        public readonly recordingPath: string = '',
        public readonly farRecordingPath: string = '',
        public readonly segmentStartInput: string = '',
        public readonly segmentEndInput: string = '',
        public readonly isLoading: boolean = false,
        public readonly enrolledTherapistUuid: string | null = null,
        public readonly error: string | null = null,
        public readonly notification: ConsoleNotification | null = null,
    ) {}
}
