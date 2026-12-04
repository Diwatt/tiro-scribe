/**
 * RecordingPermissionException - Exception for permission-related errors
 */

import { TiroScribeException } from './TiroScribeException';

export class RecordingPermissionException extends TiroScribeException {
    public constructor(message = 'Audio recording permission denied', originalError?: Error) {
        super(message, 'RECORDING_PERMISSION_DENIED', originalError);
        this.name = 'RecordingPermissionException';
    }
}
