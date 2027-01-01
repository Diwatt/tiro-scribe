import type { ConsoleNotification } from './ConsoleNotification';
import { TherapistEnrollmentForm } from './TherapistEnrollmentForm';

/** Observable state of {@link TherapistEnrollmentState}: the form inputs are kept raw, as typed. */
export class TherapistEnrollmentReading {
    public readonly recordingPath: string;
    public readonly farRecordingPath: string;
    public readonly segmentStartInput: string;
    public readonly segmentEndInput: string;
    public readonly isLoading: boolean;
    public readonly enrolledTherapistUuid: string | null;
    public readonly error: string | null;
    public readonly notification: ConsoleNotification | null;

    public constructor(
        form: TherapistEnrollmentForm = new TherapistEnrollmentForm(),
        isLoading: boolean = false,
        enrolledTherapistUuid: string | null = null,
        error: string | null = null,
        notification: ConsoleNotification | null = null,
    ) {
        this.recordingPath = form.recordingPath;
        this.farRecordingPath = form.farRecordingPath;
        this.segmentStartInput = form.segmentStartInput;
        this.segmentEndInput = form.segmentEndInput;
        this.isLoading = isLoading;
        this.enrolledTherapistUuid = enrolledTherapistUuid;
        this.error = error;
        this.notification = notification;
    }
}
