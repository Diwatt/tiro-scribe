/**
 * NoActiveRecordingException - Exception when no recording is active
 */

import { TiroScribeException } from './TiroScribeException';

export class NoActiveRecordingException extends TiroScribeException {
    public constructor() {
        super('No active recording', 'NO_ACTIVE_RECORDING');
        this.name = 'NoActiveRecordingException';

        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, NoActiveRecordingException);
        }
    }
}
