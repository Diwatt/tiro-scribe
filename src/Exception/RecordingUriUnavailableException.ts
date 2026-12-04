/**
 * RecordingUriUnavailableException - Exception when recording URI is not available
 */

import { TiroScribeException } from './TiroScribeException';

export class RecordingUriUnavailableException extends TiroScribeException {
    public constructor(originalError?: Error) {
        super('Recording URI not available', 'RECORDING_URI_UNAVAILABLE', originalError);
        this.name = 'RecordingUriUnavailableException';
    }
}
