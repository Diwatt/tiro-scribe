import { DatabaseException } from './DatabaseException';

/** Thrown when no active therapist exists yet: recording cannot start without one. */
export class NoActiveTherapistException extends DatabaseException {
    public constructor() {
        super(
            'No active therapist found. Please set up a therapist profile before recording encounters.',
            'NO_ACTIVE_THERAPIST',
        );
        this.name = 'NoActiveTherapistException';

        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, NoActiveTherapistException);
        }
    }
}
