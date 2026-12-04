/**
 * RecordingFilePathNotAvailableException - Exception when file path is not available after starting recorder
 *
 * This should never happen if SecureRecorder.start() succeeds, as it guarantees a file path.
 * This exception exists as a defensive check for type safety (no non-null assertions).
 */

import { TiroScribeException } from './TiroScribeException';

export class RecordingFilePathNotAvailableException extends TiroScribeException {
    public constructor() {
        super(
            'Recording file path not available after starting recorder. This indicates a bug in SecureRecorder.',
            'FILE_PATH_NOT_AVAILABLE',
        );
        this.name = 'RecordingFilePathNotAvailableException';

        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, RecordingFilePathNotAvailableException);
        }
    }
}
