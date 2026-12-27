import { TiroScribeException } from './TiroScribeException';

/** Thrown when the platform cannot hand a file to another app. */
export class SharingUnavailableException extends TiroScribeException {
    public constructor(originalError?: Error) {
        super('Sharing is not available on this device.', 'SHARING_UNAVAILABLE', originalError);
        this.name = 'SharingUnavailableException';
    }
}
